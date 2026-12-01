// Talby Windows native messaging bridge. No browser automation or arbitrary
// execution lives here: it only carries bounded frames to the authenticated app.
using System;
using System.IO;
using System.IO.Pipes;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using Microsoft.Win32;

static class TalbyBrowserHost {
    const string ExtensionId = "mddlbakjdnimkiemjmidenjdckhhmpdf";
    const string HostName = "com.talby.browser";
    const string RegistryPath = @"Software\Google\Chrome\NativeMessagingHosts\com.talby.browser";
    const int MaxFrame = 262144;
    static readonly UTF8Encoding Utf8 = new UTF8Encoding(false, true);
    static readonly byte[] Entropy = Encoding.UTF8.GetBytes("Talby browser bridge v1");
    static readonly string DirectoryPath = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
    static string ConfigPath { get { return Path.Combine(DirectoryPath, "bridge.json"); } }
    static string ManifestPath { get { return Path.Combine(DirectoryPath, HostName + ".json"); } }
    static JavaScriptSerializer Json() { return new JavaScriptSerializer { MaxJsonLength = MaxFrame, RecursionLimit = 20 }; }
    static byte[] Encode(object value) { return Utf8.GetBytes(Json().Serialize(value)); }
    static Dictionary<string,object> Decode(byte[] bytes) {
        var result = Json().DeserializeObject(Utf8.GetString(bytes)) as Dictionary<string,object>;
        if(result == null) throw new InvalidDataException(); return result;
    }
    static string Text(Dictionary<string,object> obj, string key) {
        object value; return obj.TryGetValue(key, out value) ? value as string : null;
    }
    static byte[] ReadExactly(Stream stream, int length, bool eofAllowed) {
        var bytes = new byte[length]; int offset = 0;
        while(offset < length) { int count = stream.Read(bytes, offset, length - offset); if(count == 0) { if(eofAllowed && offset == 0) return null; throw new EndOfStreamException(); } offset += count; }
        return bytes;
    }
    static byte[] ReadFrame(Stream stream) {
        var header = ReadExactly(stream, 4, true); if(header == null) return null;
        uint length = BitConverter.ToUInt32(header, 0); if(length == 0 || length > MaxFrame) throw new InvalidDataException();
        var bytes = ReadExactly(stream, (int)length, false); Decode(bytes); return bytes;
    }
    static void WriteFrame(Stream stream, byte[] bytes) {
        if(bytes.Length == 0 || bytes.Length > MaxFrame) throw new InvalidDataException();
        var header = BitConverter.GetBytes((uint)bytes.Length); stream.Write(header, 0, 4); stream.Write(bytes, 0, bytes.Length); stream.Flush();
    }
    static void Pump(Stream input, Stream output) { byte[] bytes; while((bytes = ReadFrame(input)) != null) WriteFrame(output, bytes); }
    static void Atomic(string file, byte[] bytes) {
        string temp = file + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try { File.WriteAllBytes(temp, bytes); if(File.Exists(file)) File.Replace(temp, file, null); else File.Move(temp, file); }
        finally { if(File.Exists(temp)) File.Delete(temp); }
    }
    static bool Registered() {
        using(var key = Registry.CurrentUser.OpenSubKey(RegistryPath)) return key != null && String.Equals(key.GetValue(null) as string, ManifestPath, StringComparison.OrdinalIgnoreCase);
    }
    static int Provision(bool register) {
        using(var input = Console.OpenStandardInput()) using(var bytes = new MemoryStream()) {
            var buffer = new byte[1024]; int count;
            while((count = input.Read(buffer, 0, buffer.Length)) > 0) { bytes.Write(buffer, 0, count); if(bytes.Length > 16384) throw new InvalidDataException(); }
            var values = Decode(bytes.ToArray()); string pipe = Text(values, "pipe"), token = Text(values, "token");
            if(pipe == null || token == null || !Regex.IsMatch(pipe, "^talby-browser-[a-f0-9]{32}$") || !Regex.IsMatch(token, "^[a-f0-9]{64}$")) throw new InvalidDataException();
            byte[] secret = ProtectedData.Protect(Encoding.ASCII.GetBytes(token), Entropy, DataProtectionScope.CurrentUser);
            Atomic(ConfigPath, Encode(new { version = 1, pipe = pipe, protectedToken = Convert.ToBase64String(secret) }));
            Atomic(ManifestPath, Encode(new { name = HostName, description = "Talby browser connection", path = Assembly.GetExecutingAssembly().Location, type = "stdio", allowed_origins = new[] { "chrome-extension://" + ExtensionId + "/" } }));
            if(register) using(var key = Registry.CurrentUser.CreateSubKey(RegistryPath)) key.SetValue(null, ManifestPath, RegistryValueKind.String);
            Console.WriteLine(Json().Serialize(new { ok = true, registered = register && Registered() })); return 0;
        }
    }
    static int Unregister() {
        if(Registered()) Registry.CurrentUser.DeleteSubKeyTree(RegistryPath, false);
        if(File.Exists(ConfigPath)) File.Delete(ConfigPath);
        if(File.Exists(ManifestPath)) File.Delete(ManifestPath);
        Console.WriteLine("{\"ok\":true}"); return 0;
    }
    static int Bridge(string origin) {
        if(origin != "chrome-extension://" + ExtensionId + "/") return 2;
        var info = new FileInfo(ConfigPath); if(!info.Exists || info.Length > 16384) return 3;
        var config = Decode(File.ReadAllBytes(ConfigPath)); string pipeName = Text(config, "pipe");
        if(pipeName == null || !Regex.IsMatch(pipeName, "^talby-browser-[a-f0-9]{32}$")) return 3;
        string token = Encoding.ASCII.GetString(ProtectedData.Unprotect(Convert.FromBase64String(Text(config, "protectedToken")), Entropy, DataProtectionScope.CurrentUser));
        if(!Regex.IsMatch(token, "^[a-f0-9]{64}$")) return 3;
        using(var pipe = new NamedPipeClientStream(".", pipeName, PipeDirection.InOut, PipeOptions.Asynchronous)) {
            pipe.Connect(2000);
            WriteFrame(pipe, Encode(new { type = "host-hello", protocol = 1, origin = origin, token = token }));
            using(var input = Console.OpenStandardInput()) using(var output = Console.OpenStandardOutput()) {
                var incoming = Task.Run(() => Pump(input, pipe));
                var outgoing = Task.Run(() => Pump(pipe, output));
                Task.WaitAny(incoming, outgoing); pipe.Dispose(); return 0;
            }
        }
    }
    public static int Main(string[] args) {
        try {
            if(args.Length == 1 && args[0] == "--version") { Console.WriteLine("{\"version\":1,\"platform\":\"windows\"}"); return 0; }
            if(args.Length == 1 && args[0] == "--status") { Console.WriteLine(Json().Serialize(new { registered = Registered(), configured = File.Exists(ConfigPath) })); return 0; }
            if(args.Length == 1 && args[0] == "--provision") return Provision(true);
            if(args.Length == 1 && args[0] == "--provision-no-register") return Provision(false);
            if(args.Length == 1 && args[0] == "--unregister") return Unregister();
            if(args.Length >= 1 && args.Length <= 2) return Bridge(args[0]);
            return 2;
        } catch { Console.Error.WriteLine("Talby browser bridge is unavailable. Open Talby and reconnect the browser."); return 1; }
    }
}
