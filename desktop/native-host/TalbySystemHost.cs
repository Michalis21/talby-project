// Talby system helper: quick computer controls and dictation typing.
// One JSON request on stdin, one JSON result on stdout, then exit. No network,
// no shell, no files, no clipboard. Every change reads the value back so Talby
// reports only what Windows confirms.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Management;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

internal sealed class Failure : Exception {
    public readonly string Code; public readonly bool MayHaveRun;
    public Failure(string code,string message,bool mayHaveRun=false):base(message){Code=code;MayHaveRun=mayHaveRun;}
}

[ComImport,Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] internal class MMDeviceEnumeratorCom {}
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IMMDeviceEnumerator {
    [PreserveSig] int EnumAudioEndpoints(int dataFlow,int stateMask,out IMMDeviceCollection devices);
    [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow,int role,out IMMDevice device);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IMMDevice {
    [PreserveSig] int Activate(ref Guid iid,int clsCtx,IntPtr activationParams,[MarshalAs(UnmanagedType.IUnknown)] out object endpoint);
    [PreserveSig] int OpenPropertyStore(int access,out IPropertyStore properties);
    [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
}
[Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IMMDeviceCollection {
    [PreserveSig] int GetCount(out uint count);
    [PreserveSig] int Item(uint index,out IMMDevice device);
}
[StructLayout(LayoutKind.Sequential,Pack=4)] internal struct PropertyKey { public Guid Format; public uint Id; }
[StructLayout(LayoutKind.Sequential)] internal struct PropVariant { public ushort Type,R1,R2,R3; public IntPtr Value,Extra; }
[Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IPropertyStore {
    [PreserveSig] int GetCount(out uint count);
    [PreserveSig] int GetAt(uint index,out PropertyKey key);
    [PreserveSig] int GetValue(ref PropertyKey key,out PropVariant value);
}
[Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IAudioMeterInformation {
    [PreserveSig] int GetPeakValue(out float peak);
}
// Windows' own sound flyout chooses the speakers through this one. Only the last call is used; the others keep its place in the list.
[ComImport,Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")] internal class PolicyConfigCom {}
[Guid("F8679F50-850A-41CF-9C72-430F290290C8"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IPolicyConfig {
    [PreserveSig] int GetMixFormat(IntPtr a,IntPtr b);
    [PreserveSig] int GetDeviceFormat(IntPtr a,int b,IntPtr c);
    [PreserveSig] int ResetDeviceFormat(IntPtr a);
    [PreserveSig] int SetDeviceFormat(IntPtr a,IntPtr b,IntPtr c);
    [PreserveSig] int GetProcessingPeriod(IntPtr a,int b,IntPtr c,IntPtr d);
    [PreserveSig] int SetProcessingPeriod(IntPtr a,IntPtr b);
    [PreserveSig] int GetShareMode(IntPtr a,IntPtr b);
    [PreserveSig] int SetShareMode(IntPtr a,IntPtr b);
    [PreserveSig] int GetPropertyValue(IntPtr a,int b,IntPtr c,IntPtr d);
    [PreserveSig] int SetPropertyValue(IntPtr a,int b,IntPtr c,IntPtr d);
    [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id,int role);
}
// The volume mixer: one session per app that has a sound stream.
[Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IAudioSessionManager2 {
    [PreserveSig] int GetAudioSessionControl(IntPtr id,uint flags,out IntPtr control);
    [PreserveSig] int GetSimpleAudioVolume(IntPtr id,uint flags,out IntPtr volume);
    [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator sessions);
}
[Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IAudioSessionEnumerator {
    [PreserveSig] int GetCount(out int count);
    [PreserveSig] int GetSession(int index,[MarshalAs(UnmanagedType.IUnknown)] out object session);
}
[Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IAudioSessionControl2 {
    [PreserveSig] int GetState(out int state);
    [PreserveSig] int GetDisplayName(out IntPtr name);
    [PreserveSig] int SetDisplayName(IntPtr name,IntPtr context);
    [PreserveSig] int GetIconPath(out IntPtr path);
    [PreserveSig] int SetIconPath(IntPtr path,IntPtr context);
    [PreserveSig] int GetGroupingParam(out Guid group);
    [PreserveSig] int SetGroupingParam(IntPtr group,IntPtr context);
    [PreserveSig] int RegisterAudioSessionNotification(IntPtr events);
    [PreserveSig] int UnregisterAudioSessionNotification(IntPtr events);
    [PreserveSig] int GetSessionIdentifier(out IntPtr id);
    [PreserveSig] int GetSessionInstanceIdentifier(out IntPtr id);
    [PreserveSig] int GetProcessId(out uint pid);
    [PreserveSig] int IsSystemSoundsSession();
}
[Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface ISimpleAudioVolume {
    [PreserveSig] int SetMasterVolume(float level,ref Guid context);
    [PreserveSig] int GetMasterVolume(out float level);
    [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute,ref Guid context);
    [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
}
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IAudioEndpointVolume {
    [PreserveSig] int RegisterControlChangeNotify(IntPtr notify);
    [PreserveSig] int UnregisterControlChangeNotify(IntPtr notify);
    [PreserveSig] int GetChannelCount(out uint count);
    [PreserveSig] int SetMasterVolumeLevel(float level,ref Guid context);
    [PreserveSig] int SetMasterVolumeLevelScalar(float level,ref Guid context);
    [PreserveSig] int GetMasterVolumeLevel(out float level);
    [PreserveSig] int GetMasterVolumeLevelScalar(out float level);
    [PreserveSig] int SetChannelVolumeLevel(uint channel,float level,ref Guid context);
    [PreserveSig] int SetChannelVolumeLevelScalar(uint channel,float level,ref Guid context);
    [PreserveSig] int GetChannelVolumeLevel(uint channel,out float level);
    [PreserveSig] int GetChannelVolumeLevelScalar(uint channel,out float level);
    [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute,ref Guid context);
    [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
}

internal static class TalbySystemHost {
    const int MaxInput=32768,MaxText=4000;
    static bool SideEffectStarted;
    static readonly JavaScriptSerializer Json=new JavaScriptSerializer { MaxJsonLength=65536,RecursionLimit=8 };
    // Never type into sign-in, elevation or lock screens.
    static readonly HashSet<string> Blocked=new HashSet<string>(StringComparer.OrdinalIgnoreCase){"consent","CredentialUIBroker","LogonUI","LockApp","winlogon","lsass","SecurityHealthHost","KeePass","KeePassXC","1Password","Bitwarden"};

    [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort Vk; public ushort Scan; public uint Flags; public uint Time; public IntPtr Extra; }
    [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int Dx; public int Dy; public uint Data; public uint Flags; public uint Time; public IntPtr Extra; }
    [StructLayout(LayoutKind.Explicit)] struct InputUnion { [FieldOffset(0)] public MOUSEINPUT Mouse; [FieldOffset(0)] public KEYBDINPUT Key; }
    [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint Type; public InputUnion U; }
    [StructLayout(LayoutKind.Sequential)] struct PowerStatus { public byte AcLine; public byte BatteryFlag; public byte Percent; public byte SystemStatus; public int LifeTime; public int FullLifeTime; }

    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [StructLayout(LayoutKind.Sequential)] struct POINT { public int X; public int Y; }
    [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT point);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT point);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd,uint flags);
    [DllImport("user32.dll")] static extern uint GetClipboardSequenceNumber();
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd,StringBuilder text,int max);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd,StringBuilder text,int max);
    [DllImport("user32.dll",SetLastError=true)] static extern uint SendInput(uint count,INPUT[] inputs,int size);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] static extern short GetKeyState(int key);
    [DllImport("user32.dll")] static extern bool GetKeyboardState(byte[] state);
    [DllImport("user32.dll",SetLastError=true)] static extern bool LockWorkStation();
    [DllImport("kernel32.dll")] static extern bool GetSystemPowerStatus(out PowerStatus status);
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int Left,Top,Right,Bottom; }
    [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] struct MonitorInfo { public int Size; public Rect Monitor; public Rect Work; public uint Flags; [MarshalAs(UnmanagedType.ByValTStr,SizeConst=32)] public string Device; }
    delegate bool EnumWindow(IntPtr hwnd,IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindow callback,IntPtr data);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd,uint cmd);
    [DllImport("user32.dll",EntryPoint="GetWindowLongPtrW")] static extern IntPtr GetWindowLongPtr(IntPtr hwnd,int index);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd,int cmd);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hwnd,uint msg,IntPtr w,IntPtr l);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd,out Rect rect);
    [DllImport("user32.dll",SetLastError=true)] static extern bool SetWindowPos(IntPtr hwnd,IntPtr after,int x,int y,int cx,int cy,uint flags);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd,uint flags);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr monitor,ref MonitorInfo info);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd,int attribute,out Rect value,int size);
    [DllImport("dwmapi.dll")] static extern int DwmFlush();
    [DllImport("dwmapi.dll",EntryPoint="DwmGetWindowAttribute")] static extern int DwmCloaked(IntPtr hwnd,int attribute,out int value,int size);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr LoadKeyboardLayout(string id,uint flags);
    [DllImport("user32.dll")] static extern int GetKeyboardLayoutList(int count,IntPtr[] list);
    [DllImport("user32.dll")] static extern IntPtr GetKeyboardLayout(uint thread);

    static Dictionary<string,object> Obj(object value){var map=value as Dictionary<string,object>;if(map==null)throw new Failure("request","Invalid system request.");return map;}
    static string Str(Dictionary<string,object> map,string key,int max){object value;string text=map.TryGetValue(key,out value)?value as string:null;if(String.IsNullOrEmpty(text)||text.Length>max)throw new Failure("request","Invalid system request.");return text;}
    static int Int(Dictionary<string,object> map,string key,int min,int max){object value;if(!map.TryGetValue(key,out value)||!(value is int))throw new Failure("request","Invalid system request.");int n=(int)value;if(n<min||n>max)throw new Failure("request","Invalid system request.");return n;}

    static Dictionary<string,object> Describe(IntPtr hwnd){
        if(hwnd==IntPtr.Zero||!IsWindow(hwnd))throw new Failure("window","No window is in front.");
        uint pid;GetWindowThreadProcessId(hwnd,out pid);var title=new StringBuilder(512);GetWindowText(hwnd,title,512);var cls=new StringBuilder(256);GetClassName(hwnd,cls,256);
        Rect frame=Frame(hwnd);string app="",started="";try{using(var p=Process.GetProcessById((int)pid)){app=p.ProcessName;started=p.StartTime.ToUniversalTime().Ticks.ToString(CultureInfo.InvariantCulture);}}catch{}
        return new Dictionary<string,object>{{"handle",hwnd.ToInt64().ToString("X",CultureInfo.InvariantCulture)},{"pid",(int)pid},{"started",started},{"className",cls.ToString()},{"title",title.ToString()},{"app",app},{"width",Math.Max(0,frame.Right-frame.Left)},{"height",Math.Max(0,frame.Bottom-frame.Top)}};
    }

    // ---- Volume -------------------------------------------------------------
    static IAudioEndpointVolume Endpoint(){
        try{
            var enumerator=(IMMDeviceEnumerator)new MMDeviceEnumeratorCom();IMMDevice device;
            if(enumerator.GetDefaultAudioEndpoint(0,1,out device)!=0||device==null)throw new Failure("audio","No speakers or headphones are active.");
            Guid iid=typeof(IAudioEndpointVolume).GUID;object endpoint;
            if(device.Activate(ref iid,23,IntPtr.Zero,out endpoint)!=0||endpoint==null)throw new Failure("audio","Windows did not expose the volume control.");
            return (IAudioEndpointVolume)endpoint;
        }catch(Failure){throw;}catch{throw new Failure("audio","Windows did not expose the volume control.");}
    }
    static Dictionary<string,object> ReadVolume(IAudioEndpointVolume v){float level;bool muted;if(v.GetMasterVolumeLevelScalar(out level)!=0||v.GetMute(out muted)!=0)throw new Failure("audio","The volume could not be read.");return new Dictionary<string,object>{{"level",(int)Math.Round(level*100)},{"muted",muted}};}
    static object SetVolume(Dictionary<string,object> request){
        var v=Endpoint();var before=ReadVolume(v);int target;
        if(request.ContainsKey("level"))target=Int(request,"level",0,100);else target=Math.Max(0,Math.Min(100,(int)before["level"]+Int(request,"delta",-100,100)));
        Guid context=Guid.Empty;SideEffectStarted=true;
        if(v.SetMasterVolumeLevelScalar(target/100f,ref context)!=0)throw new Failure("audio","Windows rejected the volume change.",true);
        // Asking for a level is asking to hear it: unmute unless the level is zero.
        if(target>0&&(bool)before["muted"])v.SetMute(false,ref context);
        var after=ReadVolume(v);if(Math.Abs((int)after["level"]-target)>1)throw new Failure("not_verified","The volume did not reach "+target+"%.",true);
        return new {volume=after,before=before,verified=true};
    }
    // ---- Dark mode (the same two per-user values the Settings app writes) -----
    [DllImport("user32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr SendMessageTimeout(IntPtr hwnd,uint msg,IntPtr w,string l,uint flags,uint timeout,out IntPtr result);
    const string ThemeKey=@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize";
    static bool? ReadDark(){
        using(var key=Microsoft.Win32.Registry.CurrentUser.OpenSubKey(ThemeKey,false)){
            if(key==null)return null;var apps=key.GetValue("AppsUseLightTheme");if(!(apps is int))return null;return (int)apps==0;
        }
    }
    static object SetTheme(Dictionary<string,object> request){
        object raw;if(!request.TryGetValue("dark",out raw)||!(raw is bool))throw new Failure("request","Invalid system request.");bool dark=(bool)raw;
        bool? before=ReadDark();
        if(before!=dark){
            SideEffectStarted=true;
            using(var key=Microsoft.Win32.Registry.CurrentUser.CreateSubKey(ThemeKey)){
                if(key==null)throw new Failure("theme","Windows did not let Talby change the theme.",true);
                key.SetValue("AppsUseLightTheme",dark?0:1,Microsoft.Win32.RegistryValueKind.DWord);
                key.SetValue("SystemUsesLightTheme",dark?0:1,Microsoft.Win32.RegistryValueKind.DWord);
            }
            // Tell open apps and the taskbar, as the Settings app does, so the change shows without signing out.
            IntPtr ignored;SendMessageTimeout((IntPtr)0xffff,0x001A,IntPtr.Zero,"ImmersiveColorSet",0x0002,1000,out ignored);
        }
        bool? after=ReadDark();
        if(after!=dark)throw new Failure("not_verified","Windows did not confirm the theme change.",true);
        return new {dark=after,before=before,verified=true};
    }

    // ---- "Why is there no sound?" -------------------------------------------
    // Which speakers Windows plays through, what else is connected, and whether any sound is coming out right now.
    [DllImport("ole32.dll")] static extern int PropVariantClear(ref PropVariant value);
    static string DeviceName(IMMDevice device){
        try{
            IPropertyStore store;if(device.OpenPropertyStore(0,out store)!=0||store==null)return null;
            var key=new PropertyKey{Format=new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"),Id=14};PropVariant value;
            if(store.GetValue(ref key,out value)!=0)return null;
            string name=value.Type==31?Marshal.PtrToStringUni(value.Value):null;PropVariantClear(ref value);
            return String.IsNullOrWhiteSpace(name)?null:name.Length>80?name.Substring(0,80):name.Trim();
        }catch{return null;}
    }
    static object Sound(){
        var enumerator=(IMMDeviceEnumerator)new MMDeviceEnumeratorCom();IMMDevice device;
        if(enumerator.GetDefaultAudioEndpoint(0,1,out device)!=0||device==null)return new {present=false};
        string id;device.GetId(out id);var others=new List<string>();
        try{
            IMMDeviceCollection all;uint count;if(enumerator.EnumAudioEndpoints(0,1,out all)==0&&all!=null&&all.GetCount(out count)==0)
                for(uint i=0;i<count&&others.Count<4;i++){IMMDevice other;string otherId;if(all.Item(i,out other)!=0||other==null||other.GetId(out otherId)!=0||otherId==id)continue;string name=DeviceName(other);if(name!=null)others.Add(name);}
        }catch{}
        bool? playing=null;
        try{
            Guid iid=typeof(IAudioMeterInformation).GUID;object raw;
            if(device.Activate(ref iid,23,IntPtr.Zero,out raw)==0&&raw!=null){
                var meter=(IAudioMeterInformation)raw;float peak;
                for(int i=0;i<8&&playing!=true;i++){if(i>0)Thread.Sleep(40);if(meter.GetPeakValue(out peak)==0)playing=peak>0.0005f;}
            }
        }catch{}
        return new {present=true,output=DeviceName(device),others=others,playing=playing,volume=ReadVolume(Endpoint())};
    }

    // ---- Which speakers, and the microphone ---------------------------------
    // 1 speakers, 3 headphones, 5 headset, 9 a screen or TV; -1 when Windows doesn't say.
    static int DeviceForm(IMMDevice device){
        try{
            IPropertyStore store;if(device.OpenPropertyStore(0,out store)!=0||store==null)return -1;
            var key=new PropertyKey{Format=new Guid("1DA5D803-D492-4EDD-8C23-E0C0FFEE7F0E"),Id=0};PropVariant value;
            if(store.GetValue(ref key,out value)!=0)return -1;
            int form=value.Type==19?(int)(value.Value.ToInt64()&0xffffffffL):-1;PropVariantClear(ref value);return form;
        }catch{return -1;}
    }
    static string DefaultId(IMMDeviceEnumerator enumerator,int flow,int role){IMMDevice device;string id;return enumerator.GetDefaultAudioEndpoint(flow,role,out device)==0&&device!=null&&device.GetId(out id)==0?id:null;}
    static object Output(Dictionary<string,object> request){
        var enumerator=(IMMDeviceEnumerator)new MMDeviceEnumeratorCom();string want=request.ContainsKey("id")?Str(request,"id",200):null,before=DefaultId(enumerator,0,1);
        IMMDeviceCollection all;uint count;if(enumerator.EnumAudioEndpoints(0,1,out all)!=0||all==null||all.GetCount(out count)!=0)throw new Failure("audio","Windows did not list the speakers.");
        var ids=new List<string>();var names=new List<string>();var forms=new List<int>();
        for(uint i=0;i<count&&ids.Count<16;i++){IMMDevice device;string id;if(all.Item(i,out device)!=0||device==null||device.GetId(out id)!=0)continue;string name=DeviceName(device);if(name==null)continue;ids.Add(id);names.Add(name);forms.Add(DeviceForm(device));}
        if(want!=null){
            if(!ids.Contains(want))throw new Failure("audio","Those speakers are not connected any more.");
            {
                IPolicyConfig policy;try{policy=(IPolicyConfig)new PolicyConfigCom();}catch{throw new Failure("unavailable","This Windows does not let apps choose the speakers.");}
                SideEffectStarted=true;
                // Sounds, music and calls together, as the Windows sound flyout does.
                for(int role=0;role<3;role++)if(policy.SetDefaultEndpoint(want,role)!=0)throw new Failure("audio","Windows rejected the change of speakers.",true);
                string after=DefaultId(enumerator,0,1);for(int i=0;i<20&&after!=want;i++){Thread.Sleep(25);after=DefaultId(enumerator,0,1);}
                if(after!=want)throw new Failure("not_verified","Windows did not confirm the change of speakers.",true);
            }
        }
        string now=DefaultId(enumerator,0,1);var devices=new List<object>();
        for(int i=0;i<ids.Count;i++)devices.Add(new {id=ids[i],name=names[i],form=forms[i],current=ids[i]==now});
        return new {devices=devices,before=before,current=now,verified=want==null||now==want};
    }
    // open: the person says nobody can hear them, so the microphone is unmuted, and raised if it was turned right down.
    static object Microphone(Dictionary<string,object> request){
        object raw;bool open=request.TryGetValue("open",out raw)&&raw is bool&&(bool)raw;
        var enumerator=(IMMDeviceEnumerator)new MMDeviceEnumeratorCom();IMMDevice device;
        if(enumerator.GetDefaultAudioEndpoint(1,1,out device)!=0||device==null)return new {present=false};
        Guid iid=typeof(IAudioEndpointVolume).GUID;object endpoint;
        if(device.Activate(ref iid,23,IntPtr.Zero,out endpoint)!=0||endpoint==null)return new {present=true,name=DeviceName(device)};
        var volume=(IAudioEndpointVolume)endpoint;
        if(open){
            Guid context=Guid.Empty;SideEffectStarted=true;
            if(volume.SetMute(false,ref context)!=0)throw new Failure("audio","Windows rejected the microphone change.",true);
            if((int)ReadVolume(volume)["level"]<20)volume.SetMasterVolumeLevelScalar(0.8f,ref context);
        }
        var state=ReadVolume(volume);return new {present=true,name=DeviceName(device),level=state["level"],muted=state["muted"]};
    }

    // ---- What is working the PC hard ----------------------------------------
    // The processor time of every program over a short moment. Names only: no window titles, files or command lines.
    static object Busy(){
        var before=new Dictionary<int,double>();var clock=Stopwatch.StartNew();
        foreach(Process p in Process.GetProcesses())using(p){try{before[p.Id]=p.TotalProcessorTime.TotalMilliseconds;}catch{}}
        Thread.Sleep(900);
        double span=0;var sum=new Dictionary<string,double>(StringComparer.OrdinalIgnoreCase);double all=0;
        foreach(Process p in Process.GetProcesses())using(p){
            try{double was,now=p.TotalProcessorTime.TotalMilliseconds;if(p.Id==0||!before.TryGetValue(p.Id,out was)||now<=was)continue;double had;sum.TryGetValue(p.ProcessName,out had);sum[p.ProcessName]=had+now-was;all+=now-was;}catch{}
        }
        span=clock.Elapsed.TotalMilliseconds*Environment.ProcessorCount;
        var names=new List<string>(sum.Keys);names.Sort(delegate(string a,string b){return sum[b].CompareTo(sum[a]);});
        var apps=new List<object>();foreach(string name in names){if(apps.Count>=24)break;apps.Add(new {name=name,share=Math.Round(sum[name]/span*100,1)});}
        return new {busy=Math.Min(100,Math.Round(all/span*100)),apps=apps};
    }
    [StructLayout(LayoutKind.Sequential)] struct BinInfo{public int Size;public long Bytes;public long Items;}
    [DllImport("shell32.dll",CharSet=CharSet.Unicode)] static extern int SHQueryRecycleBin(string root,ref BinInfo info);
    static object Bin(){
        var info=new BinInfo{Size=Marshal.SizeOf(typeof(BinInfo))};
        if(SHQueryRecycleBin(null,ref info)!=0)throw new Failure("unavailable","Windows did not report the Recycle Bin.");
        return new {size=info.Bytes,items=info.Items};
    }

    // ---- The volume of one app ----------------------------------------------
    static Dictionary<string,object> ReadApp(ISimpleAudioVolume v){float level;bool muted;if(v.GetMasterVolume(out level)!=0||v.GetMute(out muted)!=0)throw new Failure("audio","Windows did not report the app's volume.",true);return new Dictionary<string,object>{{"level",(int)Math.Round(level*100)},{"muted",muted}};}
    static object AppVolume(Dictionary<string,object> request){
        object raw;var names=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if(request.TryGetValue("apps",out raw)&&raw is System.Collections.IEnumerable&&!(raw is string))foreach(object n in (System.Collections.IEnumerable)raw){string s=n as string;if(String.IsNullOrEmpty(s)||s.Length>60||names.Count>=16)throw new Failure("request","Invalid system request.");names.Add(s);}
        else throw new Failure("request","Invalid system request.");
        bool except=request.TryGetValue("except",out raw)&&raw is bool&&(bool)raw;if(names.Count==0&&!except)throw new Failure("request","Name an app.");
        int own=0;if(request.ContainsKey("talbyPid"))own=Int(request,"talbyPid",1,int.MaxValue);
        bool? mute=null;if(request.TryGetValue("muted",out raw)){if(!(raw is bool))throw new Failure("request","Invalid system request.");mute=(bool)raw;}
        int? level=null,delta=null;if(request.ContainsKey("level"))level=Int(request,"level",0,100);if(request.ContainsKey("delta"))delta=Int(request,"delta",-100,100);
        if((mute.HasValue?1:0)+(level.HasValue?1:0)+(delta.HasValue?1:0)!=1)throw new Failure("request","Invalid system request.");
        var changed=new List<object>();var enumerator=(IMMDeviceEnumerator)new MMDeviceEnumeratorCom();IMMDeviceCollection all;uint devices;
        // Every connected output: an app can play through headphones while the rest uses the speakers.
        if(enumerator.EnumAudioEndpoints(0,1,out all)!=0||all==null||all.GetCount(out devices)!=0||devices==0)throw new Failure("audio","No speakers or headphones are active.");
        for(uint d=0;d<devices;d++){
            IMMDevice device;object o;Guid iid=typeof(IAudioSessionManager2).GUID;IAudioSessionEnumerator sessions;int count;
            if(all.Item(d,out device)!=0||device==null||device.Activate(ref iid,23,IntPtr.Zero,out o)!=0||o==null)continue;
            if(((IAudioSessionManager2)o).GetSessionEnumerator(out sessions)!=0||sessions==null||sessions.GetCount(out count)!=0)continue;
            for(int i=0;i<count&&changed.Count<40;i++){
                object session;if(sessions.GetSession(i,out session)!=0||session==null)continue;
                var control=session as IAudioSessionControl2;var volume=session as ISimpleAudioVolume;if(control==null||volume==null)continue;
                int state;uint pid;if(control.GetState(out state)!=0||state==2||control.IsSystemSoundsSession()==0||control.GetProcessId(out pid)!=0||pid==0||pid==own)continue;
                string app;try{using(var p=Process.GetProcessById((int)pid))app=p.ProcessName;}catch{continue;}
                if(names.Contains(app)==except)continue;
                var before=ReadApp(volume);Guid context=Guid.Empty;SideEffectStarted=true;int want=level??Math.Max(0,Math.Min(100,(int)before["level"]+(delta??0)));
                if(mute.HasValue){if(volume.SetMute(mute.Value,ref context)!=0)throw new Failure("audio","Windows rejected the mute change.",true);}
                else{
                    if(volume.SetMasterVolume(want/100f,ref context)!=0)throw new Failure("audio","Windows rejected the volume change.",true);
                    // Louder means wanting to hear it; quieter leaves a muted app muted.
                    if(want>0&&(bool)before["muted"]&&(level.HasValue||delta>0))volume.SetMute(false,ref context);
                }
                var after=ReadApp(volume);
                if(mute.HasValue?(bool)after["muted"]!=mute.Value:Math.Abs((int)after["level"]-want)>1)throw new Failure("not_verified","Windows did not confirm the change for "+app+".",true);
                changed.Add(new Dictionary<string,object>{{"app",app.ToLowerInvariant()},{"level",after["level"]},{"muted",after["muted"]},{"before",before}});
            }
        }
        return new {apps=changed,verified=true};
    }

    static object SetMute(Dictionary<string,object> request){
        object raw;if(!request.TryGetValue("muted",out raw)||!(raw is bool))throw new Failure("request","Invalid system request.");bool muted=(bool)raw;
        var v=Endpoint();var before=ReadVolume(v);Guid context=Guid.Empty;SideEffectStarted=true;if(v.SetMute(muted,ref context)!=0)throw new Failure("audio","Windows rejected the mute change.",true);
        var after=ReadVolume(v);if((bool)after["muted"]!=muted)throw new Failure("not_verified","Windows did not confirm the mute change.",true);return new {volume=after,before=before,verified=true};
    }

    // ---- Brightness (built-in displays only) --------------------------------
    static object ReadBrightness(){
        try{using(var s=new ManagementObjectSearcher("root\\WMI","SELECT CurrentBrightness FROM WmiMonitorBrightness"))foreach(ManagementObject o in s.Get())return Convert.ToInt32(o["CurrentBrightness"],CultureInfo.InvariantCulture);}catch{}
        return null;
    }
    static object SetBrightness(Dictionary<string,object> request){
        object current=ReadBrightness();if(current==null)throw new Failure("unsupported","This display doesn't let Windows change its brightness. External monitors usually need their own buttons.");
        int target=request.ContainsKey("level")?Int(request,"level",0,100):Math.Max(0,Math.Min(100,(int)current+Int(request,"delta",-100,100)));
        SideEffectStarted=true;
        try{using(var s=new ManagementObjectSearcher("root\\WMI","SELECT * FROM WmiMonitorBrightnessMethods"))foreach(ManagementObject o in s.Get()){o.InvokeMethod("WmiSetBrightness",new object[]{(uint)1,(byte)target});break;}}
        catch{throw new Failure("brightness","Windows rejected the brightness change.",true);}
        var watch=Stopwatch.StartNew();object after=null;while(watch.ElapsedMilliseconds<1500){after=ReadBrightness();if(after!=null&&Math.Abs((int)after-target)<=2)break;Thread.Sleep(50);}
        if(after==null||Math.Abs((int)after-target)>2)throw new Failure("not_verified","The brightness did not reach "+target+"%.",true);
        return new {brightness=after,before=current,verified=true};
    }

    static object Battery(){
        PowerStatus p;if(!GetSystemPowerStatus(out p))return null;bool present=(p.BatteryFlag&128)==0&&p.BatteryFlag!=255;
        return new Dictionary<string,object>{{"present",present},{"percent",present&&p.Percent<=100?(object)(int)p.Percent:null},{"pluggedIn",p.AcLine==1},{"charging",(p.BatteryFlag&8)!=0},{"saver",p.SystemStatus==1},{"minutesLeft",present&&p.LifeTime>0?(object)(p.LifeTime/60):null}};
    }

    // ---- Keyboard -----------------------------------------------------------
    static INPUT Key(ushort vk,bool up){var i=new INPUT{Type=1};i.U.Key=new KEYBDINPUT{Vk=vk,Flags=up?2u:0u};return i;}
    static INPUT Unit(char c,bool up){var i=new INPUT{Type=1};i.U.Key=new KEYBDINPUT{Vk=0,Scan=c,Flags=4u|(up?2u:0u)};return i;}
    static bool ModifiersHeld(){foreach(int k in new[]{0x10,0x11,0x12,0x5B,0x5C})if((GetAsyncKeyState(k)&0x8000)!=0)return true;return false;}
    static object Media(Dictionary<string,object> request){
        string key=Str(request,"key",16);ushort vk=key=="play-pause"?(ushort)0xB3:key=="next"?(ushort)0xB0:key=="previous"?(ushort)0xB1:key=="stop"?(ushort)0xB2:(ushort)0;
        if(vk==0)throw new Failure("request","Choose play-pause, next, previous or stop.");
        SideEffectStarted=true;var inputs=new[]{Key(vk,false),Key(vk,true)};if(SendInput(2,inputs,Marshal.SizeOf(typeof(INPUT)))!=2)throw new Failure("blocked","Windows did not accept the media key.",true);
        // Media keys have no read-back here: the music card or player confirms them.
        return new {key=key,sent=true,verified=false};
    }

    static bool? FocusedIsPassword(){return IsPassword("FocusedElement");}
    static bool? IsPassword(string which){
        // UI Automation is loaded at run time so the helper builds without WPF references.
        bool? result=null;var worker=new Thread(()=>{try{
            var asm=Assembly.Load("UIAutomationClient, Version=4.0.0.0, Culture=neutral, PublicKeyToken=31bf3856ad364e35");
            var type=asm.GetType("System.Windows.Automation.AutomationElement");var focused=type.GetProperty(which).GetValue(null,null);if(focused==null)return;
            var current=type.GetProperty("Current").GetValue(focused,null);result=(bool)current.GetType().GetProperty("IsPassword").GetValue(current,null);
        }catch{}});
        worker.IsBackground=true;worker.SetApartmentState(ApartmentState.STA);worker.Start();worker.Join(600);return result;
    }

    // Hold to talk: waits until the shortcut's letter key is let go, or until the timeout.
    // Reads key state only; sends nothing and changes nothing. Letters A-Z only.
    static object KeyWait(Dictionary<string,object> request){
        int vk=Int(request,"key",0x41,0x5A),limit=Int(request,"timeoutMs",100,180000);
        var watch=Stopwatch.StartNew();
        while(watch.ElapsedMilliseconds<limit){if((GetAsyncKeyState(vk)&0x8000)==0)return new {released=true,heldMs=(int)watch.ElapsedMilliseconds};Thread.Sleep(15);}
        return new {released=false,heldMs=(int)watch.ElapsedMilliseconds};
    }

    static object Type(Dictionary<string,object> request){
        string text=Str(request,"text",MaxText);var target=Obj(request["target"]);string handle=Str(target,"handle",16);int pid=Int(target,"pid",1,int.MaxValue);
        int talby=request.ContainsKey("talbyPid")?Int(request,"talbyPid",1,int.MaxValue):0;
        if(!Regex.IsMatch(handle,"^[0-9A-Fa-f]{1,16}$"))throw new Failure("request","Invalid system request.");
        IntPtr hwnd=new IntPtr(Int64.Parse(handle,NumberStyles.HexNumber,CultureInfo.InvariantCulture));
        Func<bool> same=()=>{IntPtr fg=GetForegroundWindow();if(fg!=hwnd)return false;uint now;GetWindowThreadProcessId(fg,out now);return (int)now==pid;};
        if(!same())throw new Failure("focus_changed","The window you were typing in is no longer in front, so nothing was typed.");
        var window=Describe(hwnd);if(Blocked.Contains((string)window["app"])||pid==talby)throw new Failure("blocked_app","Talby doesn't type into this window.");
        if(FocusedIsPassword()==true)throw new Failure("password","Talby doesn't type into password fields.");
        // A line break in a terminal presses Enter and runs the line, so a terminal gets one line at most.
        if(text.IndexOf('\n')>=0&&Consoles.Contains((string)window["app"]))throw new Failure("terminal_multiline","Talby types only one line into a terminal, because a new line there would run it as a command. Nothing was typed.");
        var watch=Stopwatch.StartNew();while(ModifiersHeld()){if(watch.ElapsedMilliseconds>2000)throw new Failure("modifiers","Let go of the shortcut keys, then try again. Nothing was typed.");Thread.Sleep(20);}
        int size=Marshal.SizeOf(typeof(INPUT)),typed=0;var batch=new List<INPUT>();
        Action flush=()=>{if(batch.Count==0)return;if(!same())throw new Failure("focus_changed","You switched windows, so Talby stopped after "+typed+" characters.",typed>0);
            SideEffectStarted=true;var arr=batch.ToArray();uint sent=SendInput((uint)arr.Length,arr,size);if(sent!=arr.Length)throw new Failure("blocked",typed==0?"Windows blocked typing into this app. Apps running as administrator can't receive Talby's typing.":"Windows stopped Talby's typing after "+typed+" characters.",typed>0);batch.Clear();Thread.Sleep(8);};
        int pending=0;
        foreach(char raw in text){
            char c=raw=='\t'?' ':raw;if(c=='\r')continue;
            // Shift+Enter is a line break in chat apps instead of "send".
            if(c=='\n'){batch.Add(Key(0x10,false));batch.Add(Key(0x0D,false));batch.Add(Key(0x0D,true));batch.Add(Key(0x10,true));}
            else{batch.Add(Unit(c,false));batch.Add(Unit(c,true));}
            pending++;if(batch.Count>=80){flush();typed+=pending;pending=0;}
        }
        flush();typed+=pending;
        // Keystrokes were accepted by Windows. Whether the app showed them is not read back.
        return new {typed=typed,window=window,verified=false};
    }

    // Write mode's "rewrite this": presses Ctrl+C in the window the person was using, so
    // Talby can read their selection from the clipboard (Talby puts the clipboard back).
    // Same window, password and blocked-app checks as typing. Never in a terminal, where
    // Ctrl+C stops the running program. Reports whether Windows saw a new copy.
    static readonly HashSet<string> Consoles=new HashSet<string>(StringComparer.OrdinalIgnoreCase){"WindowsTerminal","OpenConsole","conhost","cmd","powershell","pwsh","wsl","bash","ubuntu","putty","kitty","mintty","alacritty","wezterm-gui","Hyper","Tabby","ConEmu","ConEmu64","Cmder"};
    static object CopySelection(Dictionary<string,object> request){
        var target=Obj(request["target"]);string handle=Str(target,"handle",16);int pid=Int(target,"pid",1,int.MaxValue);
        int talby=request.ContainsKey("talbyPid")?Int(request,"talbyPid",1,int.MaxValue):0;
        if(!Regex.IsMatch(handle,"^[0-9A-Fa-f]{1,16}$"))throw new Failure("request","Invalid system request.");
        IntPtr hwnd=new IntPtr(Int64.Parse(handle,NumberStyles.HexNumber,CultureInfo.InvariantCulture));
        IntPtr fg=GetForegroundWindow();uint now;GetWindowThreadProcessId(fg,out now);
        if(fg!=hwnd||(int)now!=pid)throw new Failure("focus_changed","The window you were using is no longer in front, so nothing was changed.");
        var window=Describe(hwnd);string app=(string)window["app"];
        if(Blocked.Contains(app)||pid==talby)throw new Failure("blocked_app","Talby doesn't read or change text in this window.");
        if(Consoles.Contains(app)||((string)window["className"])=="ConsoleWindowClass")throw new Failure("console","Talby doesn't rewrite text in terminals, because Ctrl+C there stops the running program.");
        if(FocusedIsPassword()==true)throw new Failure("password","Talby doesn't read password fields.");
        var watch=Stopwatch.StartNew();while(ModifiersHeld()){if(watch.ElapsedMilliseconds>2000)throw new Failure("modifiers","Let go of the shortcut keys, then try again. Nothing was changed.");Thread.Sleep(20);}
        uint before=GetClipboardSequenceNumber();
        var keys=new[]{Key(0x11,false),Key(0x43,false),Key(0x43,true),Key(0x11,true)};
        SideEffectStarted=true;if(SendInput(4,keys,Marshal.SizeOf(typeof(INPUT)))!=4)throw new Failure("blocked","Windows blocked Talby's copy in this app. Apps running as administrator can't receive it.");
        watch.Restart();bool copied=false;while(watch.ElapsedMilliseconds<800){if(GetClipboardSequenceNumber()!=before){copied=true;break;}Thread.Sleep(10);}
        if(copied)Thread.Sleep(30); // let the app finish writing every clipboard format
        return new {copied=copied,window=window,waitedMs=(int)watch.ElapsedMilliseconds};
    }

    // Voice corrections ("delete the last sentence"): selects back over text Talby just typed,
    // collapses a selection, or deletes it. Same window, password and blocked-app checks as
    // typing; Talby checks the selected text matches what it typed before deleting anything.
    static object EditKeys(Dictionary<string,object> request){
        string op=Str(request,"op",16);var target=Obj(request["target"]);string handle=Str(target,"handle",16);int pid=Int(target,"pid",1,int.MaxValue);
        int talby=request.ContainsKey("talbyPid")?Int(request,"talbyPid",1,int.MaxValue):0;
        if(!Regex.IsMatch(handle,"^[0-9A-Fa-f]{1,16}$"))throw new Failure("request","Invalid system request.");
        IntPtr hwnd=new IntPtr(Int64.Parse(handle,NumberStyles.HexNumber,CultureInfo.InvariantCulture));
        IntPtr fg=GetForegroundWindow();uint now;GetWindowThreadProcessId(fg,out now);
        if(fg!=hwnd||(int)now!=pid)throw new Failure("focus_changed","The window Talby typed in is no longer in front, so nothing was changed.");
        var window=Describe(hwnd);string app=(string)window["app"];
        if(Blocked.Contains(app)||pid==talby)throw new Failure("blocked_app","Talby doesn't change text in this window.");
        if(FocusedIsPassword()==true)throw new Failure("password","Talby doesn't change password fields.");
        var watch=Stopwatch.StartNew();while(ModifiersHeld()){if(watch.ElapsedMilliseconds>2000)throw new Failure("modifiers","Let go of the shortcut keys, then try again. Nothing was changed.");Thread.Sleep(20);}
        var keys=new List<INPUT>();
        if(op=="select-back"){int count=Int(request,"count",1,4000);keys.Add(Key(0x10,false));for(int i=0;i<count;i++){keys.Add(Key(0x25,false));keys.Add(Key(0x25,true));}keys.Add(Key(0x10,true));}
        else if(op=="collapse"){keys.Add(Key(0x27,false));keys.Add(Key(0x27,true));}
        else if(op=="delete"){keys.Add(Key(0x2E,false));keys.Add(Key(0x2E,true));}
        else throw new Failure("request","Choose select-back, collapse or delete.");
        SideEffectStarted=true;var arr=keys.ToArray();
        if(SendInput((uint)arr.Length,arr,Marshal.SizeOf(typeof(INPUT)))!=arr.Length)throw new Failure("blocked","Windows blocked Talby's keys in this app.",true);
        Thread.Sleep(20);
        return new {op=op,window=window,verified=false};
    }

    // Keys and scrolling for the app in front ("press Enter", "scroll down"). Same checks as edit-keys:
    // the window must still be in front, never Talby, a sign-in screen or a password manager. Only the
    // fixed key list below is accepted, so no shortcut can reach Windows itself.
    static readonly HashSet<int> PressableKeys=BuildPressable();
    static HashSet<int> BuildPressable(){var set=new HashSet<int>{0x0D,0x1B,0x09,0x20,0x08,0x2E,0x24,0x23,0x21,0x22,0x26,0x28,0x25,0x27,0xBB,0xBD};for(int k=0x70;k<=0x7B;k++)set.Add(k);for(int k=0x41;k<=0x5A;k++)set.Add(k);for(int k=0x30;k<=0x39;k++)set.Add(k);return set;}
    static Dictionary<string,object> FrontTarget(Dictionary<string,object> request,out IntPtr hwnd){
        var target=Obj(request["target"]);string handle=Str(target,"handle",16);int pid=Int(target,"pid",1,int.MaxValue);
        int talby=request.ContainsKey("talbyPid")?Int(request,"talbyPid",1,int.MaxValue):0;
        if(!Regex.IsMatch(handle,"^[0-9A-Fa-f]{1,16}$"))throw new Failure("request","Invalid system request.");
        hwnd=new IntPtr(Int64.Parse(handle,NumberStyles.HexNumber,CultureInfo.InvariantCulture));
        IntPtr fg=GetForegroundWindow();uint now;GetWindowThreadProcessId(fg,out now);
        if(fg!=hwnd||(int)now!=pid)throw new Failure("focus_changed","That window is no longer in front, so nothing was pressed.");
        var window=Describe(hwnd);string app=(string)window["app"];
        if(Blocked.Contains(app)||pid==talby)throw new Failure("blocked_app","Talby doesn't press keys in this window.");
        var watch=Stopwatch.StartNew();while(ModifiersHeld()){if(watch.ElapsedMilliseconds>2000)throw new Failure("modifiers","Let go of the shortcut keys, then try again. Nothing was pressed.");Thread.Sleep(20);}
        return window;
    }
    static object PressKeys(Dictionary<string,object> request){
        int mods=Int(request,"mods",0,7),key=Int(request,"key",1,0xFE),repeat=Int(request,"repeat",1,20);
        if(!PressableKeys.Contains(key))throw new Failure("request","That key can't be pressed.");
        if((mods&4)!=0&&(key==0x73||key==0x09||key==0x1B||key==0x20))throw new Failure("request","That shortcut controls Windows itself.");
        if(mods==0&&((key>=0x41&&key<=0x5A)||(key>=0x30&&key<=0x39)))throw new Failure("request","That key can't be pressed.");
        IntPtr hwnd;var window=FrontTarget(request,out hwnd);
        var order=new List<ushort>();if((mods&1)!=0)order.Add(0x11);if((mods&2)!=0)order.Add(0x10);if((mods&4)!=0)order.Add(0x12);
        var keys=new List<INPUT>();
        for(int r=0;r<repeat;r++){foreach(var m in order)keys.Add(Key(m,false));keys.Add(Key((ushort)key,false));keys.Add(Key((ushort)key,true));for(int i=order.Count-1;i>=0;i--)keys.Add(Key(order[i],true));}
        SideEffectStarted=true;var arr=keys.ToArray();
        if(SendInput((uint)arr.Length,arr,Marshal.SizeOf(typeof(INPUT)))!=arr.Length)throw new Failure("blocked","Windows blocked Talby's keys in this app. Apps running as administrator can't receive them.",true);
        Thread.Sleep(20);
        return new {window=window,verified=false};
    }
    // Takes the browser tab in front to a web address in one request: address bar, address, no suggestion, Enter.
    // Only a browser, only http or https, and the same window is checked before every step.
    static readonly HashSet<string> Browsers=new HashSet<string>(StringComparer.OrdinalIgnoreCase){"chrome","msedge","firefox","brave","opera","vivaldi","arc"};
    static object BrowserGo(Dictionary<string,object> request){
        string url=Str(request,"url",2000);if(!Regex.IsMatch(url,@"^https?://[\x21-\x7E]+$"))throw new Failure("request","That address can't be opened.");
        IntPtr hwnd;var window=FrontTarget(request,out hwnd);if(!Browsers.Contains((string)window["app"]))throw new Failure("not_browser","The window in front is not a browser, so nothing was typed.");
        Action<List<INPUT>,int> send=(keys,rest)=>{if(GetForegroundWindow()!=hwnd)throw new Failure("focus_changed","You switched windows, so Talby stopped.",SideEffectStarted);
            SideEffectStarted=true;var arr=keys.ToArray();if(SendInput((uint)arr.Length,arr,Marshal.SizeOf(typeof(INPUT)))!=arr.Length)throw new Failure("blocked","Windows blocked Talby's keys in this app.",true);Thread.Sleep(rest);};
        send(new List<INPUT>{Key(0x11,false),Key(0x4C,false),Key(0x4C,true),Key(0x11,true)},50);
        var text=new List<INPUT>();foreach(char c in url){text.Add(Unit(c,false));text.Add(Unit(c,true));}send(text,40);
        send(new List<INPUT>{Key(0x2E,false),Key(0x2E,true)},15);send(new List<INPUT>{Key(0x0D,false),Key(0x0D,true)},0);
        return new {window=window,verified=false};
    }
    // Caps Lock is global (not tied to the window in front), so it is read and toggled directly. A console
    // thread's key state only refreshes when asked, so it is re-synced before every read.
    static bool CapsOn(){GetKeyState(0x14);var keys=new byte[256];GetKeyboardState(keys);return (keys[0x14]&1)!=0;}
    static object CapsLock(Dictionary<string,object> request){
        string want=Str(request,"state",4);if(want!="on"&&want!="off"&&want!="read")throw new Failure("request","Invalid system request.");
        bool before=CapsOn();if(want=="read")return new {on=before,before=before};
        if(before==(want=="on"))return new {on=before,before=before};
        var arr=new[]{Key(0x14,false),Key(0x14,true)};SideEffectStarted=true;
        if(SendInput((uint)arr.Length,arr,Marshal.SizeOf(typeof(INPUT)))!=arr.Length)throw new Failure("blocked","Windows blocked Talby from pressing Caps Lock.",true);
        bool now=before;var watch=Stopwatch.StartNew();while(watch.ElapsedMilliseconds<400){Thread.Sleep(25);now=CapsOn();if(now==(want=="on"))break;}
        return new {on=now,before=before};
    }
    static object Scroll(Dictionary<string,object> request){
        string direction=Str(request,"direction",4);int amount=Int(request,"amount",1,20);
        if(direction!="up"&&direction!="down")throw new Failure("request","Invalid system request.");
        IntPtr hwnd;var window=FrontTarget(request,out hwnd);
        // The mouse wheel scrolls whatever is under the pointer. When the pointer is over the window in
        // front, use the wheel (three lines a notch, like a person); otherwise use arrow keys so the
        // scroll never lands in a different window.
        POINT at;bool over=GetCursorPos(out at)&&GetAncestor(WindowFromPoint(at),2)==hwnd;
        INPUT[] inputs;
        if(over){inputs=new INPUT[amount];for(int i=0;i<amount;i++){inputs[i]=new INPUT{Type=0};inputs[i].U.Mouse=new MOUSEINPUT{Data=unchecked((uint)(direction=="up"?120:-120)),Flags=0x0800};}}
        else{ushort vk=(ushort)(direction=="up"?0x26:0x28);var list=new List<INPUT>();for(int i=0;i<amount*3;i++){list.Add(Key(vk,false));list.Add(Key(vk,true));}inputs=list.ToArray();}
        SideEffectStarted=true;
        if(SendInput((uint)inputs.Length,inputs,Marshal.SizeOf(typeof(INPUT)))!=inputs.Length)throw new Failure("blocked","Windows blocked Talby's scrolling in this app.",true);
        return new {window=window,verified=false,method=over?"wheel":"arrows"};
    }

    // ---- Windows of running apps ------------------------------------------
    static bool AppWindow(IntPtr hwnd){
        if(!IsWindowVisible(hwnd)||GetWindow(hwnd,4)!=IntPtr.Zero)return false; // owned windows are dialogs
        long style=GetWindowLongPtr(hwnd,-16).ToInt64(),ex=GetWindowLongPtr(hwnd,-20).ToInt64();
        if((ex&0x80)!=0||(style&0x00C00000)!=0x00C00000)return false; // tool windows; no caption
        int cloaked;if(DwmCloaked(hwnd,14,out cloaked,4)==0&&cloaked!=0)return false;
        var title=new StringBuilder(4);return GetWindowText(hwnd,title,4)>0;
    }
    // An app that stopped answering. Windows then hides its window and shows a stand-in ("Ghost") in its place.
    [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr HungWindowFromGhostWindow(IntPtr hwnd);
    static IntPtr Real(IntPtr h,out bool hung){
        var cls=new StringBuilder(16);GetClassName(h,cls,16);hung=false;
        if(cls.ToString()=="Ghost"){try{IntPtr real=HungWindowFromGhostWindow(h);if(real!=IntPtr.Zero){hung=true;return real;}}catch(EntryPointNotFoundException){}}
        hung=IsHungAppWindow(h);return h;
    }
    static List<object> AppWindows(){var list=new List<object>();EnumWindows(delegate(IntPtr h,IntPtr d){try{if(AppWindow(h)){bool hung;IntPtr real=Real(h,out hung);var w=Describe(real);w["hung"]=hung;if(!Blocked.Contains((string)w["app"])&&!list.Exists(o=>(string)((Dictionary<string,object>)o)["handle"]==(string)w["handle"]))list.Add(w);}}catch{}return list.Count<60;},IntPtr.Zero);return list;}
    static IntPtr Target(Dictionary<string,object> request,out Dictionary<string,object> described){
        var target=Obj(request["target"]);string handle=Str(target,"handle",16);int pid=Int(target,"pid",1,int.MaxValue);
        if(!Regex.IsMatch(handle,"^[0-9A-Fa-f]{1,16}$"))throw new Failure("request","Invalid system request.");
        IntPtr hwnd=new IntPtr(Int64.Parse(handle,NumberStyles.HexNumber,CultureInfo.InvariantCulture));
        if(!IsWindow(hwnd))throw new Failure("closed","That window is no longer open.");
        uint now;GetWindowThreadProcessId(hwnd,out now);if((int)now!=pid)throw new Failure("changed","That window changed. Ask again.");
        described=Describe(hwnd);if(Blocked.Contains((string)described["app"]))throw new Failure("blocked_app","Talby doesn't control this window.");
        object talby;if(request.TryGetValue("talbyPid",out talby)&&talby is int&&(int)talby==pid)throw new Failure("blocked_app","Use Talby's own window buttons for Talby.");
        return hwnd;
    }
    static bool WaitFor(Func<bool> check,int ms){var w=Stopwatch.StartNew();while(w.ElapsedMilliseconds<ms){if(check())return true;Thread.Sleep(30);}return check();}
    static Rect Frame(IntPtr h){Rect r;if(DwmGetWindowAttribute(h,9,out r,Marshal.SizeOf(typeof(Rect)))!=0)GetWindowRect(h,out r);return r;}
    // Another screen: Windows' own Win + Shift + arrow, which keeps the size, a maximized window and different scaling right.
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);
    delegate bool MonitorProc(IntPtr monitor,IntPtr dc,IntPtr rect,IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr dc,IntPtr clip,MonitorProc callback,IntPtr data);
    static MonitorInfo Screen(IntPtr monitor){var info=new MonitorInfo{Size=Marshal.SizeOf(typeof(MonitorInfo))};if(!GetMonitorInfo(monitor,ref info))throw new Failure("display","The display is unavailable.");return info;}
    static object OtherScreen(IntPtr h,Dictionary<string,object> w,string to){
        if(GetSystemMetrics(80)<2)throw new Failure("one_screen","Windows sees only one screen. Connect the other one, or press Win + P and choose “Extend”.");
        if(to!="left"&&to!="right"&&to!="main"&&to!="other"&&to!="back")throw new Failure("request","Choose left, right, main or other.");
        IntPtr from=MonitorFromWindow(h,2);var here=Screen(from);bool there=to=="main"&&(here.Flags&1)!=0;
        // Windows wraps around at the edge, so "the left screen" from the leftmost one would land on the right.
        if(to=="left"||to=="right"){bool any=false;EnumDisplayMonitors(IntPtr.Zero,IntPtr.Zero,delegate(IntPtr m,IntPtr a,IntPtr b,IntPtr c){if(m!=from){var other=Screen(m).Monitor;if(to=="left"?other.Left<here.Monitor.Left:other.Left>here.Monitor.Left)any=true;}return true;},IntPtr.Zero);there=!any;}
        if(there)return new {window=w,op="screen",verified=true,already=true};
        if(!WaitFor(()=>!ModifiersHeld(),1500))throw new Failure("keys_held","Let go of the keyboard for a moment and ask again.");
        SideEffectStarted=true;if(IsIconic(h))ShowWindow(h,9);if(!Focus(h))throw new Failure("focus","Windows didn't let Talby reach that window. Click it and ask again.",true);
        ushort arrow=(ushort)(to=="left"||to=="back"?0x25:0x27);bool ok=false;
        for(int i=0;i<6&&!ok;i++){
            IntPtr before=MonitorFromWindow(h,2);
            var keys=new[]{Key(0x5B,false),Key(0x10,false),Key(arrow,false),Key(arrow,true),Key(0x10,true),Key(0x5B,true)};keys[2].U.Key.Flags|=1u;keys[3].U.Key.Flags|=1u;
            if(SendInput((uint)keys.Length,keys,Marshal.SizeOf(typeof(INPUT)))!=keys.Length)throw new Failure("blocked","Windows blocked Talby's keys in this app.",true);
            if(!WaitFor(()=>MonitorFromWindow(h,2)!=before,1500))break;
            ok=to!="main"||(Screen(MonitorFromWindow(h,2)).Flags&1)!=0;
        }
        return new {window=Describe(h),op="screen",verified=ok};
    }
    static object WindowOp(Dictionary<string,object> request){
        string op=Str(request,"op",12);Dictionary<string,object> w;IntPtr h=Target(request,out w);bool ok;
        if(op=="minimize"){SideEffectStarted=true;ShowWindow(h,6);ok=WaitFor(()=>IsIconic(h),1500);}
        else if(op=="maximize"){SideEffectStarted=true;ShowWindow(h,3);ok=WaitFor(()=>IsZoomed(h),1500);}
        else if(op=="restore"){SideEffectStarted=true;ShowWindow(h,9);ok=WaitFor(()=>!IsIconic(h),1500);if(ok)Focus(h);}
        else if(op=="screen")return OtherScreen(h,w,Str(request,"to",8));
        else if(op=="focus"){SideEffectStarted=true;if(IsIconic(h))ShowWindow(h,9);ok=Focus(h);}
        else if(op=="close"){SideEffectStarted=true;PostMessage(h,0x0010,IntPtr.Zero,IntPtr.Zero);ok=WaitFor(()=>!IsWindow(h),3000);
            return new {window=w,op=op,verified=ok,closed=ok,waiting=!ok};}
        else if(op=="left"||op=="right"){
            SideEffectStarted=true;if(IsZoomed(h)||IsIconic(h)){ShowWindow(h,9);WaitFor(()=>!IsZoomed(h)&&!IsIconic(h),1500);}
            var info=new MonitorInfo{Size=Marshal.SizeOf(typeof(MonitorInfo))};if(!GetMonitorInfo(MonitorFromWindow(h,2),ref info))throw new Failure("display","The display is unavailable.",true);
            Rect work=info.Work,want=work;int half=(work.Right-work.Left)/2;if(op=="left")want.Right=work.Left+half;else want.Left=work.Left+half;
            Rect outer;GetWindowRect(h,out outer);Rect frame=Frame(h);int l=frame.Left-outer.Left,t=frame.Top-outer.Top,r=outer.Right-frame.Right,b=outer.Bottom-frame.Bottom;
            if(!SetWindowPos(h,IntPtr.Zero,want.Left-l,want.Top-t,want.Right-want.Left+l+r,want.Bottom-want.Top+t+b,0x0014))throw new Failure("position","Windows rejected the new window position.",true);
            ok=WaitFor(()=>{Rect f=Frame(h);return Math.Abs(f.Left-want.Left)<=2&&Math.Abs(f.Right-want.Right)<=2&&Math.Abs(f.Top-want.Top)<=2&&Math.Abs(f.Bottom-want.Bottom)<=2;},1500);
            if(ok)Focus(h);
        }
        else if(op=="pin"||op=="unpin"){
            // Always on top: set or clear the topmost flag without moving, resizing or activating, then read the style back.
            SideEffectStarted=true;bool want=op=="pin";
            if(!SetWindowPos(h,new IntPtr(want?-1:-2),0,0,0,0,0x0013))throw new Failure("position","Windows rejected the change.",true);
            ok=WaitFor(()=>((GetWindowLongPtr(h,-20).ToInt64()&0x8)!=0)==want,1000);
        }
        else throw new Failure("request","Choose minimize, maximize, restore, focus, close, left, right, pin or unpin.");
        return new {window=Describe(h),op=op,verified=ok};
    }
    // Windows only lets the foreground app hand over focus; a synthetic Alt tap
    // is the documented way for an assistant acting on the user's request.
    static bool Focus(IntPtr h){
        if(GetForegroundWindow()==h)return true;
        var alt=new[]{Key(0x12,false),Key(0x12,true)};SendInput(2,alt,Marshal.SizeOf(typeof(INPUT)));
        SetForegroundWindow(h);BringWindowToTop(h);return WaitFor(()=>GetForegroundWindow()==h,1200);
    }
    static object Keyboard(Dictionary<string,object> request){
        string klid=Str(request,"layout",8);if(!Regex.IsMatch(klid,"^[0-9A-Fa-f]{8}$"))throw new Failure("request","Invalid keyboard layout.");
        int lang=Int32.Parse(klid.Substring(4),NumberStyles.HexNumber,CultureInfo.InvariantCulture);
        int n=GetKeyboardLayoutList(0,null);var layouts=new IntPtr[Math.Max(n,1)];GetKeyboardLayoutList(layouts.Length,layouts);
        bool installed=false;foreach(var l in layouts)if((l.ToInt64()&0xFFFF)==lang)installed=true;
        if(!installed)throw new Failure("not_installed","That keyboard language isn't installed in Windows. Add it in Settings > Time & language > Language & region.");
        // A remembered target is the app the person was using before they summoned Talby.
        Dictionary<string,object> described;IntPtr fg=request.ContainsKey("target")?Target(request,out described):GetForegroundWindow();if(fg==IntPtr.Zero)throw new Failure("window","No window is in front.");
        IntPtr hkl=LoadKeyboardLayout(klid,1);SideEffectStarted=true;PostMessage(fg,0x0050,IntPtr.Zero,hkl);
        uint pid;uint thread=GetWindowThreadProcessId(fg,out pid);
        bool ok=WaitFor(()=>(GetKeyboardLayout(thread).ToInt64()&0xFFFF)==lang,1500);
        if(ok&&request.ContainsKey("target"))Focus(fg);
        return new {window=Describe(fg),language=lang,verified=ok};
    }

    // ---- Everyday Windows settings that people only notice when they are wrong (CAT-A419) ----
    // One name, one whole number, and the value from before for undo. The same per-user values the Settings app and Explorer write.
    [DllImport("user32.dll",EntryPoint="SystemParametersInfoW",SetLastError=true)] static extern bool ParameterRead(uint action,uint size,ref int value,uint flags);
    [DllImport("user32.dll",EntryPoint="SystemParametersInfoW",SetLastError=true)] static extern bool ParameterWrite(uint action,uint size,IntPtr value,uint flags);
    [StructLayout(LayoutKind.Sequential)] struct Sticky{public uint Size;public uint Flags;}
    [DllImport("user32.dll",EntryPoint="SystemParametersInfoW",SetLastError=true)] static extern bool ParameterSticky(uint action,uint size,ref Sticky value,uint flags);
    [DllImport("user32.dll",EntryPoint="FindWindowExW",CharSet=CharSet.Unicode)] static extern IntPtr FindChild(IntPtr parent,IntPtr after,string cls,string title);
    [DllImport("user32.dll",EntryPoint="SendMessageTimeoutW")] static extern IntPtr SendCommand(IntPtr hwnd,uint msg,IntPtr w,IntPtr l,uint flags,uint timeout,out IntPtr result);
    [DllImport("shell32.dll")] static extern void SHChangeNotify(int what,uint flags,IntPtr a,IntPtr b);
    [StructLayout(LayoutKind.Sequential)] struct AppBar{public int Size;public IntPtr Window;public uint Message;public uint Edge;public Rect Area;public IntPtr Param;}
    [DllImport("shell32.dll")] static extern IntPtr SHAppBarMessage(uint message,ref AppBar data);
    [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] struct Device{public int Size;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=32)] public string Name;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=128)] public string Text;public uint State;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=128)] public string Id;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=128)] public string Key;}
    [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] struct Mode{
        [MarshalAs(UnmanagedType.ByValTStr,SizeConst=32)] public string Name;public ushort Spec,Driver,Size,Extra;public uint Fields;public int X,Y;public uint Orientation,Fixed;
        public short Color,Duplex,YResolution,TrueType,Collate;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=32)] public string Form;public ushort LogPixels;
        public uint Bits,Width,Height,Flags,Frequency,IcmMethod,IcmIntent,Media,Dither,Reserved1,Reserved2,PanningWidth,PanningHeight;}
    [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] struct NamedMonitor{public int Size;public Rect Monitor;public Rect Work;public uint Flags;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=32)] public string Name;}
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern bool EnumDisplayDevices(string device,uint index,ref Device value,uint flags);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern bool EnumDisplaySettings(string device,int mode,ref Mode value);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int ChangeDisplaySettingsEx(string device,ref Mode mode,IntPtr hwnd,uint flags,IntPtr data);
    [DllImport("user32.dll",EntryPoint="GetMonitorInfoW",CharSet=CharSet.Unicode)] static extern bool MonitorName(IntPtr monitor,ref NamedMonitor info);
    const string ExplorerKey=@"Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced";
    static int Kept(string name,int usual){using(var key=Microsoft.Win32.Registry.CurrentUser.OpenSubKey(ExplorerKey,false)){object v=key==null?null:key.GetValue(name);return v is int?(int)v:usual;}}
    static void Keep(string name,int value){using(var key=Microsoft.Win32.Registry.CurrentUser.CreateSubKey(ExplorerKey)){if(key==null)throw new Failure("setting","Windows did not let Talby change that.",true);key.SetValue(name,value,Microsoft.Win32.RegistryValueKind.DWord);}}
    // Open folder windows and the desktop show the change right away.
    static void RefreshFolders(){
        SHChangeNotify(0x08000000,0,IntPtr.Zero,IntPtr.Zero);
        try{var type=System.Type.GetTypeFromProgID("Shell.Application");object shell=Activator.CreateInstance(type),windows=type.InvokeMember("Windows",BindingFlags.InvokeMethod,null,shell,null);
            int count=(int)windows.GetType().InvokeMember("Count",BindingFlags.GetProperty,null,windows,null);
            for(int i=0;i<count&&i<40;i++){object w=windows.GetType().InvokeMember("Item",BindingFlags.InvokeMethod,null,windows,new object[]{i});if(w!=null)w.GetType().InvokeMember("Refresh",BindingFlags.InvokeMethod,null,w,null);}
        }catch{}
        IntPtr view=DesktopView(),ignored;if(view!=IntPtr.Zero)SendCommand(view,0x0111,(IntPtr)0x7103,IntPtr.Zero,2,1000,out ignored);
    }
    static IntPtr DesktopView(){
        IntPtr view=FindChild(FindChild(IntPtr.Zero,IntPtr.Zero,"Progman",null),IntPtr.Zero,"SHELLDLL_DefView",null);
        for(IntPtr w=IntPtr.Zero;view==IntPtr.Zero&&(w=FindChild(IntPtr.Zero,w,"WorkerW",null))!=IntPtr.Zero;)view=FindChild(w,IntPtr.Zero,"SHELLDLL_DefView",null);
        return view;
    }
    static Mode ModeOf(string device){var m=new Mode{Size=(ushort)Marshal.SizeOf(typeof(Mode))};if(!EnumDisplaySettings(device,-1,ref m))throw new Failure("display","The display is unavailable.");return m;}
    // The screen to talk about: the one named, else the one in front if it is turned, else the only turned one.
    static string TurnedScreen(){
        IntPtr front=GetForegroundWindow();var info=new NamedMonitor{Size=Marshal.SizeOf(typeof(NamedMonitor))};string here=null;
        if(MonitorName(MonitorFromWindow(front,1),ref info)){here=info.Name;if(ModeOf(here).Orientation!=0)return here;}
        string turned=null;int found=0;
        for(uint i=0;i<16;i++){var d=new Device{Size=Marshal.SizeOf(typeof(Device))};if(!EnumDisplayDevices(null,i,ref d,0))break;if((d.State&1)==0)continue;if(here==null)here=d.Name;if(ModeOf(d.Name).Orientation!=0){turned=d.Name;found++;}}
        if(found==1)return turned;if(here==null)throw new Failure("display","The display is unavailable.");return here;
    }
    static void Turn(string device,int to){
        var m=ModeOf(device);if(((m.Orientation^(uint)to)&1)!=0){uint w=m.Width;m.Width=m.Height;m.Height=w;}
        m.Orientation=(uint)to;m.Fields=0x80|0x80000|0x100000;int got=ChangeDisplaySettingsEx(device,ref m,IntPtr.Zero,1,IntPtr.Zero);
        if(got!=0)throw new Failure("display","This screen or its driver doesn't let Windows turn the picture. If it has its own menu or button for that, use it.",true);
    }
    static int ReadSetting(string name,string device){
        int v=0;
        switch(name){
            case "mouse-speed":if(!ParameterRead(0x0070,0,ref v,0))throw new Failure("setting","Windows did not report the mouse speed.");return v;
            case "mouse-swap":return GetSystemMetrics(23)!=0?1:0;
            case "sticky-keys":{var k=new Sticky{Size=8};if(!ParameterSticky(0x003A,8,ref k,0))throw new Failure("setting","Windows did not report Sticky Keys.");return (k.Flags&1)!=0?2:(k.Flags&4)!=0?1:0;}
            case "taskbar-hide":{var bar=new AppBar{Size=Marshal.SizeOf(typeof(AppBar))};return (SHAppBarMessage(4,ref bar).ToInt64()&1)!=0?1:0;}
            case "taskbar-left":return Kept("TaskbarAl",1)==0?1:0;
            case "desktop-icons":{IntPtr view=DesktopView(),list=view==IntPtr.Zero?IntPtr.Zero:FindChild(view,IntPtr.Zero,"SysListView32",null);return list!=IntPtr.Zero?IsWindowVisible(list)?1:0:Kept("HideIcons",0)==0?1:0;}
            case "file-endings":return Kept("HideFileExt",1)==0?1:0;
            case "hidden-files":return Kept("Hidden",2)==1?1:0;
            case "screen-turn":return (int)ModeOf(device).Orientation;
        }
        throw new Failure("request","Unsupported setting.");
    }
    static object Setting(Dictionary<string,object> request){
        string name=Str(request,"name",20),device=null;
        if(name=="screen-turn"){device=request.ContainsKey("device")?Str(request,"device",32):TurnedScreen();if(!Regex.IsMatch(device,@"^\\\\\.\\DISPLAY\d{1,3}$"))throw new Failure("request","Invalid display.");}
        int before=ReadSetting(name,device),least=name=="mouse-speed"?1:0,most=name=="mouse-speed"?20:name=="screen-turn"?3:name=="sticky-keys"?2:1,to;
        if(request.ContainsKey("value"))to=Int(request,"value",least,most);else if(request.ContainsKey("delta"))to=Math.Max(least,Math.Min(most,before+Int(request,"delta",-20,20)));else return new {name=name,value=before,before=before,device=device,verified=true};
        if(name=="taskbar-left"&&Environment.OSVersion.Version.Build<22000&&BuildNumber()<22000)throw new Failure("windows10","Windows 10 always starts the taskbar on the left.");
        if(to==before)return new {name=name,value=before,before=before,device=device,verified=true};
        SideEffectStarted=true;IntPtr ignored;
        switch(name){
            case "mouse-speed":ParameterWrite(0x0071,0,(IntPtr)to,3);break;
            case "mouse-swap":ParameterWrite(0x0021,(uint)to,IntPtr.Zero,3);break;
            case "sticky-keys":{var k=new Sticky{Size=8};ParameterSticky(0x003A,8,ref k,0);k.Flags=to==0?k.Flags&~5u:to==1?(k.Flags&~1u)|4u:k.Flags|5u;ParameterSticky(0x003B,8,ref k,3);break;}
            case "taskbar-hide":{var bar=new AppBar{Size=Marshal.SizeOf(typeof(AppBar)),Window=FindChild(IntPtr.Zero,IntPtr.Zero,"Shell_TrayWnd",null)};var now=SHAppBarMessage(4,ref bar).ToInt64();bar.Param=(IntPtr)(to==1?now|1:now&~1L);SHAppBarMessage(10,ref bar);break;}
            case "taskbar-left":Keep("TaskbarAl",to==1?0:1);SendMessageTimeout((IntPtr)0xffff,0x001A,IntPtr.Zero,"TraySettings",2,1000,out ignored);break;
            case "desktop-icons":{IntPtr view=DesktopView();if(view==IntPtr.Zero)throw new Failure("setting","Windows' desktop isn't running right now.");SendCommand(view,0x0111,(IntPtr)0x7402,IntPtr.Zero,2,2000,out ignored);break;}
            case "file-endings":Keep("HideFileExt",to==1?0:1);RefreshFolders();break;
            case "hidden-files":Keep("Hidden",to==1?1:2);RefreshFolders();break;
            case "screen-turn":Turn(device,to);break;
        }
        int after=before;WaitFor(()=>(after=ReadSetting(name,device))==to,2000);
        if(after!=to)throw new Failure("not_verified","Windows did not confirm the change.",true);
        return new {name=name,value=after,before=before,device=device,verified=true};
    }
    static int BuildNumber(){using(var key=Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion",false)){int n;return key!=null&&int.TryParse(Convert.ToString(key.GetValue("CurrentBuildNumber")),out n)?n:0;}}

    static object Execute(Dictionary<string,object> request){
        string action=Str(request,"action",24);
        if(action=="version")return new {protocol=1,platform="windows-x64",capabilities=new[]{"volume","mute","sound","output","microphone","app-volume","brightness","battery","lock","media","foreground","type","apps","window","keyboard","key-wait","copy-selection","edit-keys","press-keys","browser-go","frames","scroll","theme","screen-off","caps-lock","setting"}};
        if(action=="status"){object volume=null;try{volume=ReadVolume(Endpoint());}catch{}return new {volume=volume,brightness=ReadBrightness(),battery=Battery()};}
        // Two finished frames: whatever was hidden before this call is off the screen when it returns.
        if(action=="frames"){if(DwmFlush()!=0||DwmFlush()!=0)throw new Failure("unavailable","Windows did not report its frames.");return new {shown=2};}
        if(action=="foreground")return new {window=Describe(GetForegroundWindow())};
        if(action=="volume")return SetVolume(request);
        if(action=="mute")return SetMute(request);
        if(action=="sound")return Sound();
        if(action=="output")return Output(request);
        if(action=="microphone")return Microphone(request);
        if(action=="busy")return Busy();
        if(action=="bin")return Bin();
        if(action=="app-volume")return AppVolume(request);
        if(action=="theme")return SetTheme(request);
        if(action=="caps-lock")return CapsLock(request);
        if(action=="setting")return Setting(request);
        // Screens go dark until the mouse moves or a key is pressed, as with the power button on many laptops.
        if(action=="screen-off"){SideEffectStarted=true;PostMessage((IntPtr)0xffff,0x0112,(IntPtr)0xF170,(IntPtr)2);return new {requested=true,verified=false};}
        if(action=="brightness")return SetBrightness(request);
        if(action=="lock"){SideEffectStarted=true;if(!LockWorkStation())throw new Failure("lock","Windows did not lock the computer.",true);return new {requested=true,verified=false};}
        if(action=="media")return Media(request);
        if(action=="type")return Type(request);
        if(action=="copy-selection")return CopySelection(request);
        if(action=="edit-keys")return EditKeys(request);
        if(action=="press-keys")return PressKeys(request);
        if(action=="browser-go")return BrowserGo(request);
        if(action=="scroll")return Scroll(request);
        if(action=="key-wait")return KeyWait(request);
        if(action=="apps")return new {windows=AppWindows()};
        if(action=="window")return WindowOp(request);
        if(action=="keyboard")return Keyboard(request);
        throw new Failure("request","Unsupported system action.");
    }

    // One request in, one JSON reply out. Shared by the one-shot mode and the serve loop.
    static string Answer(string input){
        SideEffectStarted=false;
        try{if(input.Length>MaxInput)throw new Failure("request","System request is too large.");
            var result=Execute(Obj(Json.DeserializeObject(input)));return Json.Serialize(new {ok=true,data=result});}
        catch(Failure error){return Json.Serialize(new {ok=false,error=new {code=error.Code,message=error.Message,mayHaveRun=error.MayHaveRun||SideEffectStarted}});}
        catch{return Json.Serialize(new {ok=false,error=new {code="unavailable",message="This Windows control is unavailable right now.",mayHaveRun=SideEffectStarted}});}
    }

    [STAThread]
    public static int Main(string[] args){
        Console.InputEncoding=new UTF8Encoding(false);Console.OutputEncoding=new UTF8Encoding(false);
        // --serve: stay running and answer one request per line, so Talby pays process start-up
        // (about 75 ms on Windows) once instead of on every action. Ends when Talby closes stdin.
        if(args.Length==1&&args[0]=="--serve"){
            // Answer one version request before reading stdin, so the JSON and dispatch code is compiled
            // while the person is still speaking and the first real request is as quick as the rest.
            Answer("{\"action\":\"version\"}");
            // The password-field check loads UI Automation the first time, which takes over half a second. Do that now,
            // so the first typed words are instant and the check never runs out of time. Only the empty desktop is asked:
            // asking the app in front would switch on its accessibility mode, which costs that app speed for nothing.
            new Thread(()=>IsPassword("RootElement")){IsBackground=true}.Start();
            var output=Console.Out;string line;
            while((line=Console.In.ReadLine())!=null){if(line.Length==0)continue;output.Write(Answer(line));output.Write("\n");output.Flush();}
            return 0;
        }
        var input=new StringBuilder();var buffer=new char[1024];int count;
        while((count=Console.In.Read(buffer,0,buffer.Length))>0){input.Append(buffer,0,count);if(input.Length>MaxInput)break;}
        var reply=Answer(input.ToString());Console.Write(reply);return reply.StartsWith("{\"ok\":true")?0:2;
    }
}
