using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Automation;
using System.Windows.Automation.Text;
using Microsoft.Win32;

internal static class TalbyDesktopHost {
    const int MaxInput = 16384;
    static bool SideEffectStarted;
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 65536, RecursionLimit = 12 };
    static readonly HashSet<string> Blocked = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "consent", "CredentialUIBroker", "LogonUI", "LockApp", "winlogon", "System", "lsass", "SecurityHealthHost" };
    sealed class Failure : Exception { public readonly string Code; public readonly bool MayHaveRun; public Failure(string code,string message,bool mayHaveRun=false):base(message){Code=code;MayHaveRun=mayHaveRun;} }
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int Left,Top,Right,Bottom; }
    [StructLayout(LayoutKind.Sequential)] struct Point { public int X,Y; }
    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] struct MonitorInfo { public int Size; public Rect Monitor,Work; public uint Flags; [MarshalAs(UnmanagedType.ByValTStr,SizeConst=32)] public string Device; }
    delegate bool EnumWindow(IntPtr hwnd,IntPtr data);
    delegate bool EnumMonitor(IntPtr monitor,IntPtr hdc,ref Rect rect,IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindow callback,IntPtr data);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd,uint command);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd,StringBuilder text,int max);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd,StringBuilder text,int max);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
    [DllImport("user32.dll",EntryPoint="GetWindowLongPtrW")] static extern IntPtr GetWindowLongPtr(IntPtr hwnd,int index);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd,out Rect rect);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd,int attribute,out int value,int size);
    [DllImport("dwmapi.dll",EntryPoint="DwmGetWindowAttribute")] static extern int DwmGetFrame(IntPtr hwnd,int attribute,out Rect value,int size);
    [DllImport("user32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern bool SetProp(IntPtr hwnd,string name,IntPtr value);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr GetProp(IntPtr hwnd,string name);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr RemoveProp(IntPtr hwnd,string name);
    [DllImport("user32.dll",SetLastError=true)] static extern bool SetWindowPos(IntPtr hwnd,IntPtr after,int x,int y,int width,int height,uint flags);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr hwnd,int command);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    // The window in front, never one of its own parts: after a box was ticked, Windows has reported the box itself,
    // which has no title bar, so every later step was refused (CAT-A326). For a top-level window this changes nothing.
    static IntPtr Front(){IntPtr hwnd=GetForegroundWindow(),root=hwnd==IntPtr.Zero?hwnd:GetAncestor(hwnd,2);return root==IntPtr.Zero?hwnd:root;}
    [DllImport("user32.dll")] static extern bool GetCursorPos(out Point point);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point point);
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x,int y);
    [DllImport("user32.dll")] static extern void keybd_event(byte key,byte scan,uint flags,UIntPtr extra);
    [DllImport("user32.dll")] static extern void mouse_event(uint flags,int dx,int dy,uint data,UIntPtr extra);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd,uint flags);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(Point point,uint flags);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd,uint flags);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr monitor,ref MonitorInfo info);
    [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr hdc,IntPtr clip,EnumMonitor callback,IntPtr data);

    static Dictionary<string,object> Obj(object value){var map=value as Dictionary<string,object>;if(map==null)throw new Failure("request","Invalid desktop request.");return map;}
    static string Str(Dictionary<string,object> map,string key,int max){object value;string text=map.TryGetValue(key,out value)?value as string:null;if(String.IsNullOrEmpty(text)||text.Length>max)throw new Failure("request","Invalid desktop request.");return text;}
    static IntPtr Handle(Dictionary<string,object> target){ulong value;string text=Str(target,"handle",16);if(!Regex.IsMatch(text,"^[0-9A-Fa-f]{1,16}$")||!UInt64.TryParse(text,NumberStyles.HexNumber,CultureInfo.InvariantCulture,out value)||value==0||value>Int64.MaxValue)throw new Failure("target","Choose a current window again.");return new IntPtr((long)value);}
    static Dictionary<string,object> Bounds(Rect r){return new Dictionary<string,object>{{"x",r.Left},{"y",r.Top},{"width",r.Right-r.Left},{"height",r.Bottom-r.Top}};}
    static Rect Frame(IntPtr hwnd){Rect r;if(DwmGetFrame(hwnd,9,out r,Marshal.SizeOf(typeof(Rect)))!=0&&!GetWindowRect(hwnd,out r))throw new Failure("window","The window bounds are unavailable.");return r;}
    static MonitorInfo Monitor(IntPtr monitor){var result=new MonitorInfo { Size=Marshal.SizeOf(typeof(MonitorInfo)) };if(monitor==IntPtr.Zero||!GetMonitorInfo(monitor,ref result))throw new Failure("display","The display is unavailable.");return result;}
    static MonitorInfo ActiveDisplay(){Point point;if(!GetCursorPos(out point))throw new Failure("display","The active display could not be determined.");return Monitor(MonitorFromPoint(point,2));}
    static MonitorInfo NamedDisplay(string device){IntPtr found=IntPtr.Zero;EnumDisplayMonitors(IntPtr.Zero,IntPtr.Zero,delegate(IntPtr m,IntPtr h,ref Rect r,IntPtr d){if(Monitor(m).Device==device){found=m;return false;}return true;},IntPtr.Zero);return Monitor(found);}
    // A window that belongs to another one is a dialog ("Save changes?", Find, Open). It is never offered for connecting or arranging,
    // but when it is in front it is exactly what "click Don't Save" means.
    static Dictionary<string,object> Describe(IntPtr hwnd,bool front=false){
        if(!IsWindow(hwnd)||!IsWindowVisible(hwnd)||!front&&GetWindow(hwnd,4)!=IntPtr.Zero)throw new Failure("window","This window is no longer available.");
        long style=GetWindowLongPtr(hwnd,-16).ToInt64(),extended=GetWindowLongPtr(hwnd,-20).ToInt64();if((style&0x00C00000L)==0||(extended&0x80)!=0)throw new Failure("window","Choose an ordinary application window.");
        int cloaked;if(DwmGetWindowAttribute(hwnd,14,out cloaked,4)==0&&cloaked!=0)throw new Failure("window","The window is on another desktop or is hidden.");
        var title=new StringBuilder(181);GetWindowText(hwnd,title,title.Capacity);if(title.Length==0)throw new Failure("window","The window has no available title.");
        var cls=new StringBuilder(257);GetClassName(hwnd,cls,cls.Capacity);if(cls.ToString()=="Progman"||cls.ToString()=="WorkerW"||cls.ToString()=="Shell_TrayWnd")throw new Failure("window","The Windows desktop is not an application window.");
        uint pid;GetWindowThreadProcessId(hwnd,out pid);if(pid==0||pid>Int32.MaxValue)throw new Failure("window","The window process is unavailable.");
        using(var process=Process.GetProcessById((int)pid)){
            string name=process.ProcessName;if(Blocked.Contains(name)||process.SessionId!=Process.GetCurrentProcess().SessionId)throw new Failure("protected","This protected window cannot be connected.");
            string app=cls.ToString()=="ApplicationFrameWindow"&&String.Equals(name,"ApplicationFrameHost",StringComparison.OrdinalIgnoreCase)
                ? FrameAppName(hwnd,process.SessionId)??name : name;
            return new Dictionary<string,object>{{"handle",hwnd.ToInt64().ToString("X",CultureInfo.InvariantCulture)},{"pid",(int)pid},{"started",process.StartTime.ToUniversalTime().Ticks.ToString(CultureInfo.InvariantCulture)},{"className",cls.ToString()},{"title",title.ToString()},{"app",app},{"bounds",Bounds(Frame(hwnd))},{"minimized",IsIconic(hwnd)},{"maximized",IsZoomed(hwnd)},{"resizable",(style&0x40000L)!=0}};
        }
    }
    static string Property(Dictionary<string,object> request){string nonce=Str(request,"nonce",64);if(!Regex.IsMatch(nonce,"^[a-f0-9]{64}$"))throw new Failure("request","Invalid window grant.");return "Talby.Window."+nonce;}
    static Dictionary<string,object> Verify(Dictionary<string,object> target){var current=Describe(Handle(target));foreach(string key in new[]{"handle","pid","started","className"}){object expected;if(!target.TryGetValue(key,out expected)||Convert.ToString(expected,CultureInfo.InvariantCulture)!=Convert.ToString(current[key],CultureInfo.InvariantCulture))throw new Failure("changed","The window identity changed. Choose it again.");}return current;}
    static void Wait(Func<bool> predicate,string message,bool mayHaveRun,string code="not_verified"){var watch=Stopwatch.StartNew();while(watch.ElapsedMilliseconds<1800){if(predicate())return;Thread.Sleep(25);}throw new Failure(code,message,mayHaveRun);}
    static bool Near(Rect a,Rect b){return Math.Abs(a.Left-b.Left)<=2&&Math.Abs(a.Top-b.Top)<=2&&Math.Abs(a.Right-b.Right)<=2&&Math.Abs(a.Bottom-b.Bottom)<=2;}
    const string SpotifyFamily="SpotifyAB.SpotifyMusic_zpdnekdrzrea0";
    const string CalculatorFamily="Microsoft.WindowsCalculator_8wekyb3d8bbwe";
    const string NotepadFamily="Microsoft.WindowsNotepad_8wekyb3d8bbwe";
    const string PaintFamily="Microsoft.Paint_8wekyb3d8bbwe";
    const string MinecraftFamily="Microsoft.MinecraftUWP_8wekyb3d8bbwe";
    const string MinecraftLauncherFamily="Microsoft.4297127D64EC6_8wekyb3d8bbwe";
    static readonly Dictionary<string,string> LaunchablePackages=new Dictionary<string,string> {
        {"spotify",SpotifyFamily+"!Spotify"},{"paint",PaintFamily+"!App"},
        {"minecraft",MinecraftFamily+"!Game"},{"minecraft-launcher",MinecraftLauncherFamily+"!Minecraft"}
    };
    static string PackageFamily(string appId){return appId.Substring(0,appId.IndexOf('!'));}
    static readonly Dictionary<string,string> RegisteredExecutables=new Dictionary<string,string> {
        {"word","winword.exe"},{"excel","excel.exe"},{"powerpoint","powerpnt.exe"},{"edge","msedge.exe"}
    };
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent,EnumWindow callback,IntPtr data);
    [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr OpenProcess(uint access,bool inherit,uint pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr process,int flags,StringBuilder file,ref int size);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern int GetPackageFamilyName(IntPtr process,ref int length,StringBuilder name);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern int FindPackagesByPackageFamily(string family,uint filters,ref uint count,IntPtr names,ref uint length,IntPtr buffer,IntPtr properties);
    [ComImport,Guid("45BA127D-10A8-46EA-8AB7-56EA9078943C")] class ActivationManager {}
    [ComImport,Guid("2E941141-7F97-4756-BA1D-9DECDE894A3D"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IActivationManager {
        [PreserveSig] int ActivateApplication([MarshalAs(UnmanagedType.LPWStr)] string id,
            [MarshalAs(UnmanagedType.LPWStr)] string arguments,uint options,out uint processId);
    }
    static bool PackageRegistered(string family){
        uint count=0,length=0;
        int status=FindPackagesByPackageFamily(family,0x10,ref count,IntPtr.Zero,ref length,IntPtr.Zero,IntPtr.Zero);
        return (status==0||status==122)&&count>0;
    }
    static object LocateApp(Dictionary<string,object> request){
        string target=Str(request,"target",12),filename;
        if(!RegisteredExecutables.TryGetValue(target,out filename))
            throw new Failure("request","This app does not use Windows executable registration.");
        var paths=new List<string>();
        foreach(var view in new[]{RegistryView.Registry64,RegistryView.Registry32}){
            using(var machine=RegistryKey.OpenBaseKey(RegistryHive.LocalMachine,view))
            using(var entry=machine.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\"+filename,false)){
                string value=entry==null?null:entry.GetValue(null) as string;
                if(String.IsNullOrWhiteSpace(value))continue;
                string file=value.Trim();
                if(file.StartsWith("\"")&&file.EndsWith("\""))file=file.Substring(1,file.Length-2);
                if(file.Length>2048||!Regex.IsMatch(file,@"^[a-zA-Z]:\\[^:\x00-\x1f""*?<>|]+$"))continue;
                file=Path.GetFullPath(file);
                if(!String.Equals(Path.GetFileName(file),filename,StringComparison.OrdinalIgnoreCase)||!File.Exists(file))continue;
                if(!paths.Exists(path=>String.Equals(path,file,StringComparison.OrdinalIgnoreCase)))paths.Add(file);
            }
        }
        return new {paths=paths};
    }
    static bool MatchAppProcess(uint pid,string executable,string family,int session){
        if(pid==0||pid>Int32.MaxValue)return false;
        try{
            using(var process=Process.GetProcessById((int)pid)){
                if(process.SessionId!=session)return false;
            }
            IntPtr handle=OpenProcess(0x1000,false,pid);
            if(handle==IntPtr.Zero)return false;
            try{
                if(!String.IsNullOrEmpty(executable)){
                    int size=2048;var file=new StringBuilder(size);
                    if(QueryFullProcessImageName(handle,0,file,ref size)&&
                        String.Equals(file.ToString(),executable,StringComparison.OrdinalIgnoreCase))return true;
                }
                return family!=null&&ReadPackageFamily(handle)==family;
            }finally{CloseHandle(handle);}
        }catch{return false;}
    }
    static string ReadPackageFamily(IntPtr handle){
        int size=128;
        var name=new StringBuilder(size);
        return GetPackageFamilyName(handle,ref size,name)==0?name.ToString():null;
    }
    static string FrameAppName(IntPtr window,int session){
        string name=null;
        var checkedPids=new HashSet<uint>();
        EnumChildWindows(window,delegate(IntPtr child,IntPtr ignored){
            uint pid;GetWindowThreadProcessId(child,out pid);
            if(pid==0||pid>Int32.MaxValue||!checkedPids.Add(pid))return true;
            try{
                using(var process=Process.GetProcessById((int)pid)){
                    if(process.SessionId!=session)return true;
                }
                IntPtr handle=OpenProcess(0x1000,false,pid);
                if(handle==IntPtr.Zero)return true;
                try{
                    string family=ReadPackageFamily(handle);
                    if(family==CalculatorFamily)name="calculator";
                    else if(family==NotepadFamily)name="notepad";
                    else if(family==SpotifyFamily)name="spotify";
                    else if(family==PaintFamily)name="paint";
                    else if(family==MinecraftFamily)name="minecraft";
                    else if(family==MinecraftLauncherFamily)name="minecraft-launcher";
                }finally{CloseHandle(handle);}
            }catch{}
            return name==null;
        },IntPtr.Zero);
        return name;
    }
    static bool AppWindow(string target,string executable){
        string appId;
        string family=target=="calculator"?CalculatorFamily:target=="notepad"?NotepadFamily:
            LaunchablePackages.TryGetValue(target,out appId)?PackageFamily(appId):null;
        bool visible=false;int session=Process.GetCurrentProcess().SessionId;
        var seen=new Dictionary<uint,bool>();
        Func<uint,bool> matches=delegate(uint pid){
            bool result;if(!seen.TryGetValue(pid,out result)){result=MatchAppProcess(pid,executable,family,session);seen[pid]=result;}return result;
        };
        EnumWindows(delegate(IntPtr window,IntPtr data){
            if(!IsWindowVisible(window)||GetWindow(window,4)!=IntPtr.Zero)return true;
            int cloaked;if(DwmGetWindowAttribute(window,14,out cloaked,4)==0&&cloaked!=0)return true;
            Rect bounds;if(!GetWindowRect(window,out bounds)||bounds.Right-bounds.Left<40||bounds.Bottom-bounds.Top<32)return true;
            var cls=new StringBuilder(128);GetClassName(window,cls,cls.Capacity);
            if(target=="explorer"&&cls.ToString()!="CabinetWClass"&&cls.ToString()!="ExploreWClass")return true;
            if(target!="explorer"&&(cls.ToString()=="Progman"||cls.ToString()=="WorkerW"||cls.ToString()=="Shell_TrayWnd"))return true;
            if((GetWindowLongPtr(window,-20).ToInt64()&0x80)!=0)return true;
            uint pid;GetWindowThreadProcessId(window,out pid);
            visible=matches(pid);
            if(!visible&&family!=null&&cls.ToString()=="ApplicationFrameWindow"){
                EnumChildWindows(window,delegate(IntPtr child,IntPtr ignored){
                    uint childPid;GetWindowThreadProcessId(child,out childPid);
                    visible=matches(childPid);return !visible;
                },IntPtr.Zero);
            }
            return !visible;
        },IntPtr.Zero);
        return visible;
    }
    static object ProbeApp(Dictionary<string,object> request){
        string target=Str(request,"target",32);
        if(target!="calculator"&&target!="notepad"&&target!="explorer"&&target!="chrome"&&!LaunchablePackages.ContainsKey(target)&&
            !RegisteredExecutables.ContainsKey(target))
            throw new Failure("request","Unsupported app identity.");
        string executable=request.ContainsKey("path")?Str(request,"path",2048):null;
        if(executable!=null&&(!Path.IsPathRooted(executable)||Path.GetExtension(executable).ToLowerInvariant()!=".exe"))
            throw new Failure("request","Invalid app verification path.");
        string filename;
        if(RegisteredExecutables.TryGetValue(target,out filename)&&
            (executable==null||!String.Equals(Path.GetFileName(executable),filename,StringComparison.OrdinalIgnoreCase)))
            throw new Failure("request","The verification path does not match the requested app.");
        string appId;
        bool registered=LaunchablePackages.TryGetValue(target,out appId)&&PackageRegistered(PackageFamily(appId));
        return new {visible=AppWindow(target,executable),registered=registered};
    }
    static object LaunchPackage(Dictionary<string,object> request){
        string target=Str(request,"target",32),appId;
        if(!LaunchablePackages.TryGetValue(target,out appId)||!PackageRegistered(PackageFamily(appId)))
            throw new Failure("app_unavailable","The requested Windows app package is unavailable.");
        string arguments=null;
        if(request.ContainsKey("uri")){
            string uri=Str(request,"uri",2415);
            if(target!="spotify" || !Regex.IsMatch(uri,@"\Aspotify:(?:track:[A-Za-z0-9]{22}|search:(?:[A-Za-z0-9_.!~*'()-]|%[A-Fa-f0-9]{2}){1,800})\z"))
                throw new Failure("request","Invalid Spotify destination.");
            arguments="--protocol-uri="+uri;
        }
        var manager=(IActivationManager)new ActivationManager();
        try{
            uint pid;
            SideEffectStarted=true;
            if(manager.ActivateApplication(appId,arguments,0,out pid)<0||pid==0)
                throw new Failure("app_unavailable","Windows did not acknowledge launching the requested app.",true);
            return new {dispatched=true};
        }finally{Marshal.FinalReleaseComObject(manager);}
    }
    // ---- Window contents through UI Automation ("Read and use controls" grant) ----
    // Accessibility text only: no screenshots, no mouse or keyboard injection.
    // Password fields are never read or written. Output stays under the 64 KB pipe limit.
    const int MaxElements=150,MaxChars=24000,MaxDepth=25,ReadBudgetMs=2500;
    static string Clip(string value,int max){if(String.IsNullOrEmpty(value))return "";string text=Regex.Replace(value,"[\\x00-\\x1f\\x7f]+"," ").Trim();return text.Length>max?text.Substring(0,max-3)+"...":text;}
    static string RuntimeKey(AutomationElement element){int[] id=element.GetRuntimeId();var parts=new string[id.Length];for(int i=0;i<id.Length;i++)parts[i]=id[i].ToString(CultureInfo.InvariantCulture);return String.Join(".",parts);}
    static List<string> Abilities(AutomationElement element,bool password){
        var list=new List<string>();object pattern;
        if(element.TryGetCurrentPattern(InvokePattern.Pattern,out pattern))list.Add("click");
        if(element.TryGetCurrentPattern(TogglePattern.Pattern,out pattern))list.Add("toggle");
        if(element.TryGetCurrentPattern(SelectionItemPattern.Pattern,out pattern))list.Add("select");
        if(element.TryGetCurrentPattern(ExpandCollapsePattern.Pattern,out pattern))list.Add("expand");
        if(!password&&element.TryGetCurrentPattern(ValuePattern.Pattern,out pattern)&&!((ValuePattern)pattern).Current.IsReadOnly)list.Add("type");
        return list;
    }
    static object ReadWindow(IntPtr window){
        var root=AutomationElement.FromHandle(window);if(root==null)throw new Failure("unreadable","Windows did not share this window's contents.");
        var walker=TreeWalker.ControlViewWalker;var items=new List<object>();var queue=new Queue<KeyValuePair<AutomationElement,int>>();
        queue.Enqueue(new KeyValuePair<AutomationElement,int>(root,0));var watch=Stopwatch.StartNew();bool truncated=false;int chars=0;
        while(queue.Count>0){
            if(items.Count>=MaxElements||chars>=MaxChars||watch.ElapsedMilliseconds>ReadBudgetMs){truncated=true;break;}
            var pair=queue.Dequeue();var element=pair.Key;AutomationElement.AutomationElementInformation info;
            try{info=element.Current;}catch{continue;}
            if(pair.Value>0&&info.IsOffscreen)continue;
            if(pair.Value>0){
                bool password=info.IsPassword;string name=Clip(info.Name,160),value="";object pattern;
                if(!password){try{if(element.TryGetCurrentPattern(ValuePattern.Pattern,out pattern))value=Clip(((ValuePattern)pattern).Current.Value,240);}catch{}}
                string role=info.ControlType==null?"Custom":info.ControlType.ProgrammaticName.Replace("ControlType.","");
                List<string> abilities;try{abilities=Abilities(element,password);}catch{abilities=new List<string>();}
                if(name.Length>0||value.Length>0||abilities.Count>0){
                    try{items.Add(new Dictionary<string,object>{{"ref",RuntimeKey(element)},{"role",role},{"name",name},{"value",value},{"enabled",info.IsEnabled},{"password",password},{"actions",abilities.ToArray()}});chars+=name.Length+value.Length+80;}catch{}
                }
            }
            if(pair.Value<MaxDepth){try{for(var child=walker.GetFirstChild(element);child!=null;child=walker.GetNextSibling(child))queue.Enqueue(new KeyValuePair<AutomationElement,int>(child,pair.Value+1));}catch{}}
        }
        return new {elements=items,truncated=truncated};
    }
    static object ActWindow(IntPtr window,Dictionary<string,object> request){
        string key=Str(request,"ref",200),op=Str(request,"op",8);
        if(!Regex.IsMatch(key,"^-?[0-9]{1,10}(\\.-?[0-9]{1,10}){0,15}$"))throw new Failure("request","Invalid window control.");
        string[] parts=key.Split('.');var id=new int[parts.Length];for(int i=0;i<parts.Length;i++){if(!Int32.TryParse(parts[i],NumberStyles.AllowLeadingSign,CultureInfo.InvariantCulture,out id[i]))throw new Failure("request","Invalid window control.");}
        var root=AutomationElement.FromHandle(window);if(root==null)throw new Failure("unreadable","Windows did not share this window's contents.");
        var element=root.FindFirst(TreeScope.Descendants,new PropertyCondition(AutomationElement.RuntimeIdProperty,id));
        if(element==null)throw new Failure("stale","That control is no longer in the window. Ask Talby to read the window again.");
        var info=element.Current;if(!info.IsEnabled)throw new Failure("disabled","That control is turned off right now, so nothing was done.");
        object pattern;
        if(op=="click"){
            if(!element.TryGetCurrentPattern(InvokePattern.Pattern,out pattern))throw new Failure("unsupported","Talby can't click that control.");
            SideEffectStarted=true;((InvokePattern)pattern).Invoke();return new {window=Describe(window),done=true,verified=false};
        }
        if(op=="toggle"){
            if(!element.TryGetCurrentPattern(TogglePattern.Pattern,out pattern))throw new Failure("unsupported","That control can't be switched on or off.");
            var toggle=(TogglePattern)pattern;ToggleState before=toggle.Current.ToggleState;SideEffectStarted=true;toggle.Toggle();ToggleState after=toggle.Current.ToggleState;
            return new {window=Describe(window),done=true,verified=after!=before,state=after==ToggleState.On?"On":after==ToggleState.Off?"Off":"Mixed"};
        }
        if(op=="select"){
            if(!element.TryGetCurrentPattern(SelectionItemPattern.Pattern,out pattern))throw new Failure("unsupported","That control can't be selected.");
            var item=(SelectionItemPattern)pattern;SideEffectStarted=true;item.Select();bool selected=item.Current.IsSelected;return new {window=Describe(window),done=true,verified=selected,state=selected?"Selected":"Not selected"};
        }
        if(op=="expand"){
            if(!element.TryGetCurrentPattern(ExpandCollapsePattern.Pattern,out pattern))throw new Failure("unsupported","That control can't be expanded or collapsed.");
            var expander=(ExpandCollapsePattern)pattern;bool open=expander.Current.ExpandCollapseState==ExpandCollapseState.Expanded;SideEffectStarted=true;
            if(open)expander.Collapse();else expander.Expand();var now=expander.Current.ExpandCollapseState;
            return new {window=Describe(window),done=true,verified=open?now==ExpandCollapseState.Collapsed:now==ExpandCollapseState.Expanded,state=now==ExpandCollapseState.Expanded?"Expanded":"Collapsed"};
        }
        if(op=="type"){
            if(info.IsPassword)throw new Failure("password","Talby doesn't type into password fields.");
            if(!element.TryGetCurrentPattern(ValuePattern.Pattern,out pattern))throw new Failure("unsupported","That control doesn't accept text.");
            var field=(ValuePattern)pattern;if(field.Current.IsReadOnly)throw new Failure("unsupported","That field is read-only.");
            string text=Str(request,"text",2000);SideEffectStarted=true;field.SetValue(text);string after="";try{after=field.Current.Value;}catch{}
            return new {window=Describe(window),done=true,verified=after==text};
        }
        throw new Failure("request","Choose click, toggle, select, expand or type.");
    }

    // "Click Save" in the app in front, like Windows Voice Access: only buttons, links, tabs, menu
    // items, check boxes and list items whose visible name matches what was said. Several matches are
    // listed back instead of guessing; protected windows, sign-in screens and Talby itself are refused.
    static string Fold(string text){if(String.IsNullOrEmpty(text))return "";var d=text.Normalize(NormalizationForm.FormD);var b=new StringBuilder();foreach(char c in d){if(CharUnicodeInfo.GetUnicodeCategory(c)==UnicodeCategory.NonSpacingMark)continue;b.Append(Char.IsLetterOrDigit(c)?Char.ToLowerInvariant(c):' ');}return Regex.Replace(b.ToString(),"\\s+"," ").Trim();}
    // Text boxes, dropdowns and classic menus answer to neither press nor tick: a box takes the cursor, a list opens.
    // Status bars call their labels text boxes too; only one that can hold the cursor counts.
    static Condition TextBoxCondition(){return new AndCondition(new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Edit),new PropertyCondition(AutomationElement.IsKeyboardFocusableProperty,true));}
    static Condition OpenableCondition(){return new OrCondition(new Condition[]{TextBoxCondition(),
        new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.ComboBox),new PropertyCondition(AutomationElement.IsExpandCollapsePatternAvailableProperty,true)});}
    static object Engage(AutomationElement element,Dictionary<string,object> described,string name,string kind,string part){
        object pattern;string clicked=String.IsNullOrEmpty(name)?kind:name;
        bool takesText=kind=="Edit"||kind=="ComboBox"&&element.TryGetCurrentPattern(ValuePattern.Pattern,out pattern)&&!((ValuePattern)pattern).Current.IsReadOnly;
        if(part!="dropdown"&&(takesText||part=="field")){
            if(!takesText&&kind!="ComboBox")throw new Failure("not_found","I couldn't find a text box called that in this window.");
            SideEffectStarted=true;try{element.SetFocus();}catch(Exception error){throw new Failure("focus_"+error.GetType().Name.ToLowerInvariant(),"That box didn't take the cursor, so nothing was typed.",true);}bool ready=false;var clock=Stopwatch.StartNew();
            // Proof before any typing: the cursor is in this box, or in the text part inside it.
            do{try{var walker=TreeWalker.ControlViewWalker;var at=AutomationElement.FocusedElement;for(int i=0;i<4&&at!=null&&!ready;i++){ready=at.Equals(element);at=walker.GetParent(at);}}catch{}if(!ready)Thread.Sleep(15);}while(!ready&&clock.ElapsedMilliseconds<400);
            if(part=="field"&&!ready)throw new Failure("not_focused","That box didn't take the cursor, so nothing was typed.",true);
            return new {window=described,clicked=clicked,kind=kind,verified=ready,state=ready?"Ready for typing":"Not ready"};
        }
        if(!element.TryGetCurrentPattern(ExpandCollapsePattern.Pattern,out pattern))throw new Failure("unsupported","Talby can't open that control.");
        var list=(ExpandCollapsePattern)pattern;var was=list.Current.ExpandCollapseState;bool open=was!=ExpandCollapseState.Expanded||part=="dropdown";
        if(open&&was==ExpandCollapseState.Expanded)return new {window=described,clicked=clicked,kind=kind,verified=true,unchanged=true,state="Open"};
        SideEffectStarted=true;
        try{if(open)list.Expand();else list.Collapse();}
        catch(Exception error){
            // Some classic menus announce that they open but refuse to when asked. A click on their middle does what a person would do.
            if(kind!="MenuItem"||!ClickMiddle(element))throw new Failure("open_"+error.GetType().Name.ToLowerInvariant(),"The app didn't open that. Check the window before trying again.",true);
            return new {window=described,clicked=clicked,kind=kind,verified=false,state=open?"Open":"Closed"};
        }
        var now=was;try{now=list.Current.ExpandCollapseState;}catch{}
        return new {window=described,clicked=clicked,kind=kind,verified=open?now==ExpandCollapseState.Expanded:now==ExpandCollapseState.Collapsed,state=open?"Open":"Closed"};
    }
    static bool ClickMiddle(AutomationElement element){
        System.Windows.Rect r;try{r=element.Current.BoundingRectangle;}catch{return false;}
        if(r.IsEmpty||r.Width<2||r.Height<2)return false;
        var at=new Point{X=(int)(r.X+r.Width/2),Y=(int)(r.Y+r.Height/2)};
        if(GetAncestor(WindowFromPoint(at),2)!=Front())return false;
        Point back;bool had=GetCursorPos(out back);if(!SetCursorPos(at.X,at.Y))return false;
        mouse_event(0x0002,0,0,0,UIntPtr.Zero);mouse_event(0x0004,0,0,0,UIntPtr.Zero);Thread.Sleep(40);if(had)SetCursorPos(back.X,back.Y);return true;
    }
    // By name, or by the grey hint inside an unnamed box. Null when nothing fits.
    static object EngageNamed(AutomationElement root,Dictionary<string,object> described,string wanted,int pick,string part){
        Condition what=part=="field"?new OrCondition(TextBoxCondition(),new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.ComboBox)):OpenableCondition();
        if(part=="dropdown")what=new PropertyCondition(AutomationElement.IsExpandCollapsePatternAvailableProperty,true);
        var found=root.FindAll(TreeScope.Descendants,new AndCondition(new PropertyCondition(AutomationElement.IsEnabledProperty,true),new PropertyCondition(AutomationElement.IsOffscreenProperty,false),what));
        var exact=new List<AutomationElement>();var partial=new List<AutomationElement>();int scanned=0;
        foreach(AutomationElement e in found){if(++scanned>2000)break;string name;try{var c=e.Current;name=Fold(c.Name);if(name.Length==0)name=Fold(c.HelpText);
                // The text part of a dropdown carries the same name as the dropdown around it: that is one box, not two.
                if(c.ControlType==ControlType.Edit){var up=TreeWalker.ControlViewWalker.GetParent(e);if(up!=null&&up.Current.ControlType==ControlType.ComboBox)continue;}}catch{continue;}
            if(name.Length==0||name.Length>120)continue;if(name==wanted)exact.Add(e);else if((" "+name+" ").Contains(" "+wanted+" "))partial.Add(e);}
        var matches=exact.Count>0?exact:partial;if(matches.Count==0)return null;
        if(matches.Count>1&&pick==0){var names=new List<object>();for(int i=0;i<matches.Count&&i<9;i++){var c=matches[i].Current;string label=c.ControlType.ProgrammaticName.Replace("ControlType.","");names.Add(new {name=String.IsNullOrEmpty(c.Name)?label:c.Name,kind=label});}return new {window=described,choices=names,total=matches.Count};}
        if(pick>matches.Count)throw new Failure("request","There aren't that many matches.");
        var chosen=matches[pick>0?pick-1:0];var info=chosen.Current;if(info.IsPassword)throw new Failure("password","Talby doesn't click in password fields.");
        return Engage(chosen,described,info.Name,info.ControlType.ProgrammaticName.Replace("ControlType.",""),part);
    }
    static AndCondition ClickableCondition(){return new AndCondition(new PropertyCondition(AutomationElement.IsEnabledProperty,true),new PropertyCondition(AutomationElement.IsOffscreenProperty,false),new OrCondition(new Condition[]{
            new PropertyCondition(AutomationElement.IsInvokePatternAvailableProperty,true),new PropertyCondition(AutomationElement.IsTogglePatternAvailableProperty,true),new PropertyCondition(AutomationElement.IsSelectionItemPatternAvailableProperty,true),OpenableCondition()}));}
    // "Cancel", "OK" and "Save" close their own dialog, and Windows then reports the button as gone in the middle of the press.
    // A dialog that has closed means the press worked; anything else is still a failure.
    static void Press(InvokePattern button,IntPtr window){
        SideEffectStarted=true;
        try{button.Invoke();}
        catch(Exception error){
            var clock=Stopwatch.StartNew();
            while(IsWindow(window)&&IsWindowVisible(window)){if(clock.ElapsedMilliseconds>400)throw new Failure("press_"+error.GetType().Name.ToLowerInvariant(),"The app didn't confirm that press. Check the window before trying again.",true);Thread.Sleep(20);}
        }
    }
    // "Show numbers": every clickable control in the app in front, with its place on screen (physical pixels).
    static object ClickRef(Dictionary<string,object> request){
        string key=Str(request,"ref",200);if(!Regex.IsMatch(key,"^-?[0-9]{1,10}(\\.-?[0-9]{1,10}){0,15}$"))throw new Failure("request","Invalid control.");
        string handle=Str(request,"handle",16);if(!Regex.IsMatch(handle,"^[0-9A-Fa-f]{1,16}$"))throw new Failure("request","Invalid window.");
        IntPtr window=Front();if(window.ToInt64().ToString("X",CultureInfo.InvariantCulture)!=handle.ToUpperInvariant())throw new Failure("focus_changed","A different window is in front now. Say “show numbers” again.");
        var described=Describe(window,true);string[] parts=key.Split('.');var id=new int[parts.Length];for(int i=0;i<parts.Length;i++)id[i]=Int32.Parse(parts[i],NumberStyles.AllowLeadingSign,CultureInfo.InvariantCulture);
        var root=AutomationElement.FromHandle(window);var element=root==null?null:root.FindFirst(TreeScope.Descendants,new PropertyCondition(AutomationElement.RuntimeIdProperty,id));
        if(element==null)throw new Failure("stale","That control has gone. Say “show numbers” again.");
        var info=element.Current;if(!info.IsEnabled)throw new Failure("disabled","That control is turned off right now, so nothing was clicked.");if(info.IsPassword)throw new Failure("password","Talby doesn't click in password fields.");
        string kind=info.ControlType.ProgrammaticName.Replace("ControlType.","");object pattern;
        // Read the name first: Windows looks it up on every use, and a button that closed its own dialog has none left.
        string pressed=info.Name;
        if(element.TryGetCurrentPattern(InvokePattern.Pattern,out pattern)){Press((InvokePattern)pattern,window);return new {window=described,clicked=String.IsNullOrEmpty(pressed)?kind:pressed,kind=kind,verified=false};}
        if(element.TryGetCurrentPattern(TogglePattern.Pattern,out pattern)){var t=(TogglePattern)pattern;var before=t.Current.ToggleState;SideEffectStarted=true;t.Toggle();var after=t.Current.ToggleState;return new {window=described,clicked=String.IsNullOrEmpty(info.Name)?kind:info.Name,kind=kind,verified=after!=before,state=after==ToggleState.On?"On":after==ToggleState.Off?"Off":"Mixed"};}
        if(element.TryGetCurrentPattern(SelectionItemPattern.Pattern,out pattern)){var item=(SelectionItemPattern)pattern;SideEffectStarted=true;item.Select();return new {window=described,clicked=String.IsNullOrEmpty(info.Name)?kind:info.Name,kind=kind,verified=item.Current.IsSelected,state="Selected"};}
        return Engage(element,described,pressed,kind,null);
    }
    // A menu or drop-down the app in front has open: its own process, a popup with no title bar (CAT-A512).
    static bool IsPopupOf(IntPtr popup,IntPtr window){
        if(popup==window||popup==IntPtr.Zero||!IsWindowVisible(popup))return false;
        uint mine,theirs;GetWindowThreadProcessId(popup,out mine);GetWindowThreadProcessId(window,out theirs);if(mine==0||mine!=theirs)return false;
        long style=GetWindowLongPtr(popup,-16).ToInt64();return (style&0x00C00000L)!=0x00C00000L&&(style&0x80000000L)!=0;
    }
    static object ListFront(Dictionary<string,object> request){
        int talby=0;object rawTalby;if(request.TryGetValue("talbyPid",out rawTalby)&&rawTalby is int)talby=(int)rawTalby;
        IntPtr window=Front();var described=Describe(window,true);
        if((int)described["pid"]==talby)throw new Failure("talby","Click into the app you want first, then say “show numbers”.");
        var root=AutomationElement.FromHandle(window);if(root==null)throw new Failure("unreadable","Windows did not share this window's contents.");
        var items=new List<object>();int scanned=0;
        // Asked for by cloud actions only: what an open menu holds, listed first. These are clicked by their place.
        object rawPopups;if(request.TryGetValue("popups",out rawPopups)&&rawPopups is bool&&(bool)rawPopups){
            var popups=new List<IntPtr>();EnumWindows(delegate(IntPtr w,IntPtr data){if(popups.Count<4&&IsPopupOf(w,window))popups.Add(w);return true;},IntPtr.Zero);
            foreach(var popup in popups){try{foreach(AutomationElement e in AutomationElement.FromHandle(popup).FindAll(TreeScope.Descendants,ClickableCondition())){
                if(++scanned>2000||items.Count>=40)break;
                try{var c=e.Current;if(c.IsPassword)continue;var r=c.BoundingRectangle;if(r.IsEmpty||r.Width<4||r.Height<4)continue;
                    items.Add(new {@ref=String.Join(".",Array.ConvertAll(e.GetRuntimeId(),i=>i.ToString(CultureInfo.InvariantCulture))),name=(c.Name??"").Length>80?c.Name.Substring(0,80):(c.Name??""),kind=c.ControlType.ProgrammaticName.Replace("ControlType.",""),popup=true,bounds=new {x=(int)r.X,y=(int)r.Y,width=(int)r.Width,height=(int)r.Height}});}catch{}
            }}catch{}}
        }
        // One call brings back every property, instead of one trip to the app for each, and says what is on, chosen or being typed in (CAT-A546).
        var cache=new CacheRequest();
        foreach(var p in new AutomationProperty[]{AutomationElement.NameProperty,AutomationElement.ControlTypeProperty,AutomationElement.BoundingRectangleProperty,AutomationElement.IsPasswordProperty,AutomationElement.HasKeyboardFocusProperty,TogglePattern.ToggleStateProperty,SelectionItemPattern.IsSelectedProperty})cache.Add(p);
        AutomationElementCollection found;using(cache.Activate()){found=root.FindAll(TreeScope.Descendants,ClickableCondition());}
        foreach(AutomationElement e in found){
            if(++scanned>2000||items.Count>=99)break;
            try{var c=e.Cached;if(c.IsPassword)continue;var r=c.BoundingRectangle;if(r.IsEmpty||r.Width<4||r.Height<4)continue;
                object toggled=e.GetCachedPropertyValue(TogglePattern.ToggleStateProperty,true),chosen=e.GetCachedPropertyValue(SelectionItemPattern.IsSelectedProperty,true);
                string state=toggled is ToggleState?((ToggleState)toggled==ToggleState.On?"on":"off"):chosen is bool&&(bool)chosen?"selected":c.HasKeyboardFocus?"focused":"";
                items.Add(new {@ref=String.Join(".",Array.ConvertAll(e.GetRuntimeId(),i=>i.ToString(CultureInfo.InvariantCulture))),name=(c.Name??"").Length>80?c.Name.Substring(0,80):(c.Name??""),kind=c.ControlType.ProgrammaticName.Replace("ControlType.",""),state=state,bounds=new {x=(int)r.X,y=(int)r.Y,width=(int)r.Width,height=(int)r.Height}});}catch{}
        }
        return new {window=described,items=items};
    }
    // Context for dictation: the window title and short visible texts of the app in front
    // (names in a To: field, a document's headings, a chat's member names). Talby uses them
    // only to spell names it hears; they stay in memory for one dictation. Password fields and
    // long text are skipped; the scan stops after 3,000 elements or 700 ms.
    // "What's this?": the element under the mouse pointer (or at a given point, for tests), read through UI Automation.
    // Passwords are never read. Text is capped; nothing is clicked or changed.
    static object PointElement(Dictionary<string,object> request){
        Point at;object rx,ry;
        if(request.TryGetValue("x",out rx)&&request.TryGetValue("y",out ry)){if(!(rx is int)||!(ry is int))throw new Failure("request","Invalid point.");at=new Point{X=(int)rx,Y=(int)ry};}
        else if(!GetCursorPos(out at))throw new Failure("pointer","Windows did not report the mouse position.");
        IntPtr top=GetAncestor(WindowFromPoint(at),2);if(top==IntPtr.Zero)throw new Failure("unreadable","There's no window under the mouse.");
        var described=Describe(top,true);
        AutomationElement e=null;try{e=AutomationElement.FromPoint(new System.Windows.Point(at.X,at.Y));}catch{}
        if(e==null)throw new Failure("unreadable","Windows did not share what's under the mouse.");
        string name="",kind="",value="",help="",parent="";
        try{var c=e.Current;if(c.IsPassword)throw new Failure("password","That's a password field, so Talby doesn't read it.");name=c.Name??"";kind=c.ControlType.ProgrammaticName.Replace("ControlType.","");help=c.HelpText??"";
            object pattern;if(e.TryGetCurrentPattern(ValuePattern.Pattern,out pattern))value=((ValuePattern)pattern).Current.Value??"";
            if(value.Length==0&&e.TryGetCurrentPattern(TextPattern.Pattern,out pattern))value=((TextPattern)pattern).DocumentRange.GetText(1200)??"";
        }catch(Failure){throw;}catch{}
        try{var walker=TreeWalker.ControlViewWalker;var up=walker.GetParent(e);for(int i=0;i<3&&up!=null&&parent.Length==0;i++){parent=up.Current.Name??"";up=walker.GetParent(up);}}catch{}
        Func<string,int,string> cap=(t,n)=>{t=(t??"").Trim();return t.Length>n?t.Substring(0,n):t;};
        return new {window=described,element=new {name=cap(name,600),kind=cap(kind,40),value=cap(value,1200),help=cap(help,300),parent=cap(parent,200)},x=at.X,y=at.Y};
    }
    // "Watch me": every press of the mouse, as the name of the control under it, until the person pauses, presses Esc or the
    // time is up. Nothing typed is read, a password field ends it, and Talby's own windows are not part of the task.
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    static object WatchClicks(Dictionary<string,object> request){
        int talby=0;object raw;if(request.TryGetValue("talbyPid",out raw)&&raw is int)talby=(int)raw;
        int idle=7000,limit=45000;if(request.TryGetValue("idleMs",out raw)&&raw is int)idle=Math.Max(1000,Math.Min(15000,(int)raw));
        var steps=new List<object>();var clock=System.Diagnostics.Stopwatch.StartNew();long last=0;string ended="time";
        GetAsyncKeyState(1);GetAsyncKeyState(2);GetAsyncKeyState(27);bool was=true;
        while(clock.ElapsedMilliseconds<limit&&steps.Count<13){
            Thread.Sleep(8);
            if((GetAsyncKeyState(27)&0x8000)!=0){ended="escape";break;}
            // The low bit says "pressed since the last look", so a quick tap between two looks still counts.
            bool right=(GetAsyncKeyState(2)&0x8001)!=0,down=(GetAsyncKeyState(1)&0x8001)!=0||right;
            if(down&&!was){
                Point at;if(!GetCursorPos(out at))continue;
                IntPtr top=GetAncestor(WindowFromPoint(at),2);uint pid;GetWindowThreadProcessId(top,out pid);
                if(top!=IntPtr.Zero&&pid!=talby){
                    string name="",kind="",app="";long when=clock.ElapsedMilliseconds;bool password=false;
                    try{var e=AutomationElement.FromPoint(new System.Windows.Point(at.X,at.Y));var walker=TreeWalker.ControlViewWalker;
                        password=e.Current.IsPassword;
                        for(int i=0;i<2&&e!=null&&String.IsNullOrWhiteSpace(e.Current.Name);i++)e=walker.GetParent(e);
                        if(e!=null&&!password){name=(e.Current.Name??"").Trim();kind=e.Current.ControlType.ProgrammaticName.Replace("ControlType.","");}
                    }catch{}
                    if(password)throw new Failure("password","That's a password field, so Talby stopped watching.");
                    try{app=System.Diagnostics.Process.GetProcessById((int)pid).ProcessName;}catch{}
                    steps.Add(new {name=name.Length>80?name.Substring(0,80):name,kind=kind,app=app,right=right,at=when});last=when;
                }
            }
            was=down;
            if(steps.Count>0&&!down&&clock.ElapsedMilliseconds-last>idle){ended="pause";break;}
        }
        return new {steps=steps,ended=ended};
    }
    static object ContextFront(Dictionary<string,object> request){
        string handle=Str(request,"handle",16);if(!Regex.IsMatch(handle,"^[0-9A-Fa-f]{1,16}$"))throw new Failure("request","Invalid window.");
        IntPtr window=Front();if(window.ToInt64().ToString("X",CultureInfo.InvariantCulture)!=handle.ToUpperInvariant())throw new Failure("focus_changed","A different window is in front now.");
        var described=Describe(window,true);
        var root=AutomationElement.FromHandle(window);if(root==null)throw new Failure("unreadable","Windows did not share this window's contents.");
        var texts=new List<string>();var seen=new HashSet<string>();int scanned=0;var clock=System.Diagnostics.Stopwatch.StartNew();
        Action<string> add=t=>{if(String.IsNullOrWhiteSpace(t))return;t=t.Trim();if(t.Length>160)t=t.Substring(0,160);if(seen.Add(t))texts.Add(t);};
        foreach(AutomationElement e in root.FindAll(TreeScope.Descendants,new PropertyCondition(AutomationElement.IsOffscreenProperty,false))){
            if(++scanned>3000||texts.Count>=400||clock.ElapsedMilliseconds>700)break;
            try{var c=e.Current;if(c.IsPassword)continue;add(c.Name);
                if(c.ControlType==ControlType.Edit||c.ControlType==ControlType.ComboBox){object pattern;if(e.TryGetCurrentPattern(ValuePattern.Pattern,out pattern)){string v=((ValuePattern)pattern).Current.Value;if(!String.IsNullOrEmpty(v))add(v.Length>400?v.Substring(0,400):v);}}
            }catch{}
        }
        return new {window=described,texts=texts};
    }
    // "Scroll until you see pricing" where the app shares its text: the words are looked up from the part on screen onward and brought into view,
    // without reading a single picture. Nothing is selected or typed. Only the matching words leave this process.
    static TextPattern MainText(IntPtr window,out bool whole){
        whole=false;
        object pattern;var focused=AutomationElement.FocusedElement;
        for(int i=0;i<12&&focused!=null;i++){
            var c=focused.Current;if(c.IsPassword)throw new Failure("password","Talby doesn't read password fields.");
            // A one-line box, such as a search bar, is not the page.
            if((c.ControlType==ControlType.Document||c.ControlType==ControlType.Edit&&c.BoundingRectangle.Height>120)&&focused.TryGetCurrentPattern(TextPattern.Pattern,out pattern)&&GetAncestor(new IntPtr(OwnerHandle(focused)),2)==window){whole=c.ControlType==ControlType.Edit||c.ClassName=="Edit"||(c.ClassName??"").StartsWith("RichEdit",StringComparison.OrdinalIgnoreCase);return (TextPattern)pattern;}
            if(c.NativeWindowHandle!=0&&new IntPtr(c.NativeWindowHandle)==window)break;focused=TreeWalker.ControlViewWalker.GetParent(focused);
        }
        return null;
    }
    static int OwnerHandle(AutomationElement e){for(int i=0;i<20&&e!=null;i++){int h=e.Current.NativeWindowHandle;if(h!=0)return h;e=TreeWalker.ControlViewWalker.GetParent(e);}return 0;}
    static object SeekText(Dictionary<string,object> request){
        string query=Str(request,"query",80);bool up=request.ContainsKey("up");IntPtr window=Front();var described=Describe(window,true);
        int talby=0;object rawTalby;if(request.TryGetValue("talbyPid",out rawTalby)&&rawTalby is int)talby=(int)rawTalby;
        if((int)described["pid"]==talby)throw new Failure("talby","Click into the page you want first, then say it by voice.");
        try{
            bool whole;var text=MainText(window,out whole);if(text==null)return new {window=described,state="unsupported"};
            var visible=text.GetVisibleRanges();if(visible.Length==0)return new {window=described,state="unsupported"};
            // From the top of what is on screen when looking down, and from its bottom when looking up: words already in view count.
            var area=text.DocumentRange.Clone();
            if(up)area.MoveEndpointByRange(TextPatternRangeEndpoint.End,visible[visible.Length-1],TextPatternRangeEndpoint.End);
            else area.MoveEndpointByRange(TextPatternRangeEndpoint.Start,visible[0],TextPatternRangeEndpoint.Start);
            for(int tries=0;tries<50;tries++){
                var hit=area.FindText(query,up,true);if(hit==null)return new {window=described,state="absent",whole=whole};
                if(InWord(Beside(hit,true))||InWord(Beside(hit,false))){
                    // Part of a longer word ("art" in "start"): look on from there.
                    if(up)area.MoveEndpointByRange(TextPatternRangeEndpoint.End,hit,TextPatternRangeEndpoint.Start);else area.MoveEndpointByRange(TextPatternRangeEndpoint.Start,hit,TextPatternRangeEndpoint.End);
                    continue;
                }
                var frame=Frame(window);Func<System.Windows.Rect[]> shown=()=>{var list=new List<System.Windows.Rect>();foreach(var r in hit.GetBoundingRectangles())if(r.Width>1&&r.Height>1&&r.Top>=frame.Top&&r.Bottom<=frame.Bottom&&r.Left>=frame.Left&&r.Left<frame.Right)list.Add(r);return list.ToArray();};
                var before=shown();bool moved=before.Length==0;
                if(moved){SideEffectStarted=true;hit.ScrollIntoView(!up);var clock=Stopwatch.StartNew();do{Thread.Sleep(20);before=shown();}while(before.Length==0&&clock.ElapsedMilliseconds<400);}
                if(Front()!=window)throw new Failure("changed","A different window came to the front.");
                if(before.Length==0)return new {window=described,state="moved"};
                var box=before[0];return new {window=Describe(window,true),state="found",moved=moved,name=Clip(hit.GetText(120),100),bounds=new Dictionary<string,object>{{"x",(int)box.Left},{"y",(int)box.Top},{"width",(int)Math.Ceiling(box.Width)},{"height",(int)Math.Ceiling(box.Height)}}};
            }
            return new {window=described,state="unsupported"};
        }catch(Failure){throw;}catch{return new {window=described,state="unsupported"};}
    }
    static List<TextPatternRange> WholeHits(TextPatternRange within,string words){
        var hits=new List<TextPatternRange>();var rest=within.Clone();
        for(int i=0;i<200&&hits.Count<60;i++){
            var hit=rest.FindText(words,false,true);if(hit==null)break;
            if(!InWord(Beside(hit,true))&&!InWord(Beside(hit,false)))hits.Add(hit);
            rest.MoveEndpointByRange(TextPatternRangeEndpoint.Start,hit,TextPatternRangeEndpoint.End);
        }
        return hits;
    }
    // Selects words that are on the screen in the text box you are in, through the app itself: no picture, no mouse. With "nth" it takes that one;
    // without it, words that appear more than once are only counted. The selection is read back from the app, like a selection made by mouse.
    static object SelectText(Dictionary<string,object> request){
        string query=Str(request,"query",80),handle=Str(request,"handle",20);object rawUntil;string until=request.TryGetValue("until",out rawUntil)?Str(request,"until",80):null;
        int nth=-1;object rawNth;if(request.TryGetValue("nth",out rawNth)){if(!(rawNth is int)||(int)rawNth<0||(int)rawNth>59)throw new Failure("request","Invalid choice.");nth=(int)rawNth;}
        IntPtr window=Front();var described=Describe(window,true);
        if(!String.Equals((string)described["handle"],handle,StringComparison.OrdinalIgnoreCase))throw new Failure("changed","A different window came to the front, so nothing was selected.");
        try{
            bool whole;var text=MainText(window,out whole);var visible=text==null?null:text.GetVisibleRanges();
            if(visible==null||visible.Length==0)return new {window=described,state="unsupported"};
            var area=visible[0].Clone();area.MoveEndpointByRange(TextPatternRangeEndpoint.End,visible[visible.Length-1],TextPatternRangeEndpoint.End);
            var hits=WholeHits(area,query);if(hits.Count==0)return new {window=described,state="absent"};
            TextPatternRange pick=null;
            if(until!=null){
                // "whole" takes everything from the first of the one to the last of the other: lines just put there, where a word can stand twice.
                object rawWhole;bool all=request.TryGetValue("whole",out rawWhole)&&rawWhole is bool&&(bool)rawWhole;var ends=WholeHits(area,until);
                if(all){ends.Reverse();hits.RemoveRange(1,hits.Count-1);}
                foreach(var end in ends){
                    foreach(var start in hits)if(start.CompareEndpoints(TextPatternRangeEndpoint.End,end,TextPatternRangeEndpoint.Start)<=0)pick=start;
                    if(pick!=null){pick=pick.Clone();pick.MoveEndpointByRange(TextPatternRangeEndpoint.End,end,TextPatternRangeEndpoint.End);break;}
                }
                if(pick==null)return new {window=described,state="absent"};
            }else{
                if(nth<0&&hits.Count>1)return new {window=described,state="several",count=hits.Count};
                if(nth>=hits.Count)return new {window=described,state="absent"};
                pick=hits[Math.Max(0,nth)];
            }
            SideEffectStarted=true;pick.Select();Thread.Sleep(20);
            var now=text.GetSelection();string selected=now.Length==1?now[0].GetText(4000):"",before="",after="";object editable=null;
            if(selected.Length>0)Around(now[0],out editable,out before,out after);
            return new {window=described,state="selected",count=hits.Count,clicked=true,selected=selected,editable=editable,before=before,after=after};
        }catch(Failure){throw;}catch{if(SideEffectStarted)throw;return new {window=described,state="unsupported"};}
    }
    static object ClickFront(Dictionary<string,object> request){
        if(request.ContainsKey("ref"))return ClickRef(request);
        string wanted=Fold(Str(request,"name",80));if(wanted.Length==0)throw new Failure("request","Say the name of the button to click.");
        int pick=0;object rawPick;if(request.TryGetValue("pick",out rawPick)){if(!(rawPick is int)||(int)rawPick<1||(int)rawPick>9)throw new Failure("request","Choose 1 to 9.");pick=(int)rawPick;}
        // "Tick" and "untick" name the state to end in, so a box that is already there is left alone.
        string want=null;object rawWant;if(request.TryGetValue("want",out rawWant)){want=rawWant as string;if(want!="on"&&want!="off")throw new Failure("request","Choose on or off.");}
        bool anyBox=want!=null&&wanted=="checkbox";
        int talby=0;object rawTalby;if(request.TryGetValue("talbyPid",out rawTalby)&&rawTalby is int)talby=(int)rawTalby;
        IntPtr window=Front();var described=Describe(window,true);
        if((int)described["pid"]==talby)throw new Failure("talby","Click into the app you want first, then say it by voice.");
        var root=AutomationElement.FromHandle(window);if(root==null)throw new Failure("unreadable","Windows did not share this window's contents.");
        string part=null;object rawPart;if(request.TryGetValue("part",out rawPart)){part=rawPart as string;if(part!="field"&&part!="dropdown")throw new Failure("request","Choose a text box or a dropdown.");}
        if(part!=null){var box=EngageNamed(root,described,wanted,pick,part);if(box==null)throw new Failure("not_found",part=="field"?"I couldn't find a text box called that in this window.":"I couldn't find a dropdown called that in this window.");return box;}
        Condition clickable=want!=null?(Condition)new PropertyCondition(AutomationElement.IsTogglePatternAvailableProperty,true):new OrCondition(new Condition[]{
            new PropertyCondition(AutomationElement.IsInvokePatternAvailableProperty,true),
            new PropertyCondition(AutomationElement.IsTogglePatternAvailableProperty,true),
            new PropertyCondition(AutomationElement.IsSelectionItemPatternAvailableProperty,true)});
        var found=root.FindAll(TreeScope.Descendants,new AndCondition(new PropertyCondition(AutomationElement.IsEnabledProperty,true),new PropertyCondition(AutomationElement.IsOffscreenProperty,false),clickable));
        var exact=new List<AutomationElement>();var partial=new List<AutomationElement>();int scanned=0;
        foreach(AutomationElement e in found){if(++scanned>2000)break;string name;try{name=Fold(e.Current.Name);if(anyBox){if(e.Current.ControlType==ControlType.CheckBox)exact.Add(e);continue;}}catch{continue;}if(name.Length==0||name.Length>120)continue;
            if(name==wanted)exact.Add(e);else if((" "+name+" ").Contains(" "+wanted+" "))partial.Add(e);}
        var matches=exact.Count>0?exact:partial;
        if(matches.Count==0&&want==null){var other=EngageNamed(root,described,wanted,pick,null);if(other!=null)return other;}
        if(matches.Count==0)throw new Failure("not_found",want!=null?"I couldn't find a box or switch called that in this window.":"I couldn't find a button called that in this window.");
        if(matches.Count>1&&pick==0){var names=new List<object>();for(int i=0;i<matches.Count&&i<9;i++){var c=matches[i].Current;string label=c.ControlType.ProgrammaticName.Replace("ControlType.","");names.Add(new {name=want!=null&&String.IsNullOrEmpty(c.Name)?label:c.Name,kind=label});}return new {window=described,choices=names,total=matches.Count};}
        if(pick>matches.Count)throw new Failure("request","There aren't that many matches.");
        var element=matches[pick>0?pick-1:0];var info=element.Current;object pattern;
        if(info.IsPassword)throw new Failure("password","Talby doesn't click in password fields.");
        string kind=info.ControlType.ProgrammaticName.Replace("ControlType.","");
        if(want!=null){
            if(!element.TryGetCurrentPattern(TogglePattern.Pattern,out pattern))throw new Failure("unsupported","That control can't be switched on or off.");
            var box=(TogglePattern)pattern;var goal=want=="on"?ToggleState.On:ToggleState.Off;var state=box.Current.ToggleState;bool already=state==goal;
            // A box with a third, half-ticked state may need a second press; it is pressed again only after it has visibly moved.
            for(int press=0;press<2&&state!=goal;press++){
                var was=state;SideEffectStarted=true;box.Toggle();var clock=Stopwatch.StartNew();
                do{state=box.Current.ToggleState;if(state!=was)break;Thread.Sleep(15);}while(clock.ElapsedMilliseconds<400);
                if(state==was)break;
            }
            return new {window=described,clicked=String.IsNullOrEmpty(info.Name)?kind:info.Name,kind=kind,verified=state==goal,unchanged=already,state=state==ToggleState.On?"On":state==ToggleState.Off?"Off":"Mixed"};
        }
        // Read the name first: Windows looks it up on every use, and a button that closed its own dialog has none left.
        string pressed=info.Name;
        if(element.TryGetCurrentPattern(InvokePattern.Pattern,out pattern)){Press((InvokePattern)pattern,window);return new {window=described,clicked=pressed,kind=kind,verified=false};}
        if(element.TryGetCurrentPattern(TogglePattern.Pattern,out pattern)){var t=(TogglePattern)pattern;var before=t.Current.ToggleState;SideEffectStarted=true;t.Toggle();var after=t.Current.ToggleState;return new {window=described,clicked=info.Name,kind=kind,verified=after!=before,state=after==ToggleState.On?"On":after==ToggleState.Off?"Off":"Mixed"};}
        if(element.TryGetCurrentPattern(SelectionItemPattern.Pattern,out pattern)){var item=(SelectionItemPattern)pattern;SideEffectStarted=true;item.Select();return new {window=described,clicked=info.Name,kind=kind,verified=item.Current.IsSelected,state="Selected"};}
        throw new Failure("unsupported","Talby can't click that control.");
    }

    // Text ends must be plain text: a Shift-click on a link opens a new window, and a password is never touched.
    static void PlainText(Point at,IntPtr window){
        if(GetAncestor(WindowFromPoint(at),2)!=window)throw new Failure("covered","Something is covering that text, so nothing was selected.");
        try{var walker=TreeWalker.ControlViewWalker;var e=AutomationElement.FromPoint(new System.Windows.Point(at.X,at.Y));
            for(int i=0;i<4&&e!=null;i++){var c=e.Current;var k=c.ControlType;
                if(c.IsPassword)throw new Failure("password","Talby doesn't click in password fields.");
                if(k==ControlType.Button||k==ControlType.SplitButton||k==ControlType.Hyperlink||k==ControlType.MenuItem||k==ControlType.TabItem||k==ControlType.CheckBox||k==ControlType.RadioButton)throw new Failure("unsupported","That text starts or ends on a link or button, and clicking there would open it, so nothing was selected.");
                if(k==ControlType.Edit||k==ControlType.Document||k==ControlType.Window)break;e=walker.GetParent(e);}
        }catch(Failure){throw;}catch{}
    }
    static void LeftClick(){mouse_event(0x0002,0,0,0,UIntPtr.Zero);mouse_event(0x0004,0,0,0,UIntPtr.Zero);}
    // Before any edit: can this text be changed, and what stands right beside it?
    static void Around(TextPatternRange range,out object editable,out string before,out string after){
        editable=null;before="";after="";
        try{var fixedText=range.GetAttributeValue(TextPattern.IsReadOnlyAttribute);if(fixedText is bool)editable=!(bool)fixedText;before=Beside(range,true);after=Beside(range,false);}catch{editable=null;}
    }
    static string Beside(TextPatternRange range,bool start){
        var one=range.Clone();var side=start?TextPatternRangeEndpoint.Start:TextPatternRangeEndpoint.End;var other=start?TextPatternRangeEndpoint.End:TextPatternRangeEndpoint.Start;
        one.MoveEndpointByRange(other,range,side);return one.MoveEndpointByUnit(side,TextUnit.Character,start?-1:1)==0?"":one.GetText(2);
    }
    static bool InWord(string text){return text.Length>0&&Char.IsLetterOrDigit(text[0]);}
    static bool WholeWords(TextPatternRange range,bool trim){
        bool moved=false;string text=range.GetText(4000);
        if(trim&&text.Length<4000){
            int lead=0,tail=0;while(lead<text.Length&&!Char.IsLetterOrDigit(text[lead]))lead++;while(tail<text.Length-lead&&!Char.IsLetterOrDigit(text[text.Length-1-tail]))tail++;
            if(lead<text.Length){if(lead>0){range.MoveEndpointByUnit(TextPatternRangeEndpoint.Start,TextUnit.Character,lead);moved=true;}if(tail>0){range.MoveEndpointByUnit(TextPatternRangeEndpoint.End,TextUnit.Character,-tail);moved=true;}}
        }
        foreach(bool start in new[]{true,false})for(int i=0;i<40;i++){
            text=range.GetText(4000);if(text.Length==0||text.Length>=4000||!InWord(start?text:text.Substring(text.Length-1))||!InWord(Beside(range,start)))break;
            if(range.MoveEndpointByUnit(start?TextPatternRangeEndpoint.Start:TextPatternRangeEndpoint.End,TextUnit.Character,start?-1:1)==0)break;moved=true;
        }
        return moved;
    }
    static object SelectBetween(Dictionary<string,object> request,Point from,IntPtr window,object described){
        object rx,ry;if(!request.TryGetValue("toX",out rx)||!request.TryGetValue("toY",out ry)||!(rx is int)||!(ry is int))throw new Failure("request","Invalid point.");
        var to=new Point{X=(int)rx,Y=(int)ry};PlainText(from,window);PlainText(to,window);
        Point back;bool had=GetCursorPos(out back);
        if(!SetCursorPos(from.X,from.Y))throw new Failure("pointer","Windows did not move the pointer.");
        SideEffectStarted=true;LeftClick();Thread.Sleep(40);
        // The first click may have brought something up; the second is only made if the same window is still there.
        bool same=Front()==window&&GetAncestor(WindowFromPoint(to),2)==window;
        if(same){SetCursorPos(to.X,to.Y);keybd_event(0x10,0,0,UIntPtr.Zero);try{LeftClick();Thread.Sleep(30);}finally{keybd_event(0x10,0,0x0002,UIntPtr.Zero);}}
        Thread.Sleep(30);if(had)SetCursorPos(back.X,back.Y);
        if(!same)throw new Failure("changed","A different window came to the front, so nothing was selected.");
        string selected=null,before="",after="";object editable=null;
        try{object pattern;var focused=AutomationElement.FocusedElement;
            if(focused!=null&&focused.TryGetCurrentPattern(TextPattern.Pattern,out pattern)){var ranges=((TextPattern)pattern).GetSelection();
                // The picture is a pixel or two off at times: a word cut at either end is completed, and with "trim" punctuation around the words is left out.
                object rawTrim;bool trim=request.TryGetValue("trim",out rawTrim)&&rawTrim is bool&&(bool)rawTrim;
                if(ranges.Length==1&&ranges[0].GetText(1).Length>0)try{if(WholeWords(ranges[0],trim)){ranges[0].Select();Thread.Sleep(20);ranges=((TextPattern)pattern).GetSelection();}}catch{ranges=((TextPattern)pattern).GetSelection();}
                selected="";foreach(var range in ranges)selected+=range.GetText(4000);if(selected.Length>4000)selected=selected.Substring(0,4000);
                if(ranges.Length==1&&selected.Length>0)Around(ranges[0],out editable,out before,out after);
            }
        }catch{selected=null;editable=null;}
        return new {window=described,clicked=true,selected=selected,editable=editable,before=before,after=after};
    }

    // "Click Archive" found by reading the window's pixels (UI Automation had no such name). Clicks only
    // if the same window is still in front, nothing covers the spot, and it is not a password field.
    // The paragraph at a spot, as the app itself has it, and the place in it: exact where a picture could mistake one letter for another.
    // Nothing is selected or moved. An app that shares only the name of what is there gives that, with no place in it.
    static object TextAt(Point at,IntPtr window,object described){
        try{
            var spot=new System.Windows.Point(at.X,at.Y);var walker=TreeWalker.ControlViewWalker;var e=AutomationElement.FromPoint(spot);string name="";object pattern;
            for(int i=0;i<12&&e!=null;i++){
                var c=e.Current;if(c.IsPassword)throw new Failure("password","Talby doesn't read password fields.");
                if(i==0&&(c.ControlType==ControlType.Text||c.ControlType==ControlType.Hyperlink||c.ControlType==ControlType.ListItem||c.ControlType==ControlType.DataItem))name=c.Name??"";
                if(e.TryGetCurrentPattern(TextPattern.Pattern,out pattern)){
                    var place=((TextPattern)pattern).RangeFromPoint(spot);var word=place.Clone();word.ExpandToEnclosingUnit(TextUnit.Word);
                    var block=place.Clone();block.ExpandToEnclosingUnit(TextUnit.Paragraph);string text=block.GetText(4000);
                    var before=block.Clone();before.MoveEndpointByRange(TextPatternRangeEndpoint.End,place,TextPatternRangeEndpoint.Start);
                    // Beside the words, not on them: the nearest text is not what the mouse points at.
                    foreach(var r in word.GetBoundingRectangles()){
                        var near=r;near.Inflate(r.Height*.6,r.Height*.4);
                        if(!r.IsEmpty&&near.Contains(spot)&&text.Trim().Length>0&&text.Length<4000)
                            return new {window=described,clicked=false,text=text,at=Math.Min(text.Length,before.GetText(4000).Length),box=new {x=(int)r.X,y=(int)r.Y,width=Math.Max(1,(int)r.Width),height=Math.Max(1,(int)r.Height)}};
                    }
                    break;
                }
                if(c.NativeWindowHandle!=0&&new IntPtr(c.NativeWindowHandle)==window)break;e=walker.GetParent(e);
            }
            if(name.Trim().Length>0&&name.Length<4000)return new {window=described,clicked=false,text=name,at=-1};
        }catch(Failure){throw;}catch{}
        return new {window=described,clicked=false};
    }
    static object ClickPoint(Dictionary<string,object> request){
        object rx,ry;if(!request.TryGetValue("x",out rx)||!request.TryGetValue("y",out ry)||!(rx is int)||!(ry is int))throw new Failure("request","Invalid point.");
        var at=new Point{X=(int)rx,Y=(int)ry};string handle=Str(request,"handle",20);
        int talby=0;object rawTalby;if(request.TryGetValue("talbyPid",out rawTalby)&&rawTalby is int)talby=(int)rawTalby;
        IntPtr window=Front();var described=Describe(window,true);
        if((int)described["pid"]==talby)throw new Failure("talby","Click into the app you want first, then say it by voice.");
        if(!String.Equals((string)described["handle"],handle,StringComparison.OrdinalIgnoreCase))throw new Failure("changed","A different window came to the front, so nothing was clicked.");
        IntPtr hit=GetAncestor(WindowFromPoint(at),2);if(hit!=window&&!IsPopupOf(hit,window))throw new Failure("covered","Something is covering that spot, so nothing was clicked.");
        try{var e=AutomationElement.FromPoint(new System.Windows.Point(at.X,at.Y));if(e!=null&&e.Current.IsPassword)throw new Failure("password","Talby doesn't click in password fields.");}catch(Failure){throw;}catch{}
        // "look" says what stands at the spot and presses nothing: the button around the words, when there is one.
        object rawLook;if(request.TryGetValue("look",out rawLook)&&rawLook is bool&&(bool)rawLook){
            object rawText;if(request.TryGetValue("text",out rawText)&&rawText is bool&&(bool)rawText)return TextAt(at,window,described);
            string name="",kind="";
            try{var walker=TreeWalker.ControlViewWalker;var e=AutomationElement.FromPoint(new System.Windows.Point(at.X,at.Y));
                for(int i=0;i<4&&e!=null;i++){var c=e.Current;string k=c.ControlType.ProgrammaticName.Replace("ControlType.","");bool pressable=k=="Button"||k=="SplitButton"||k=="Hyperlink"||k=="MenuItem";
                    if(i==0||pressable){name=Clip(c.Name,80);kind=k;}if(pressable)break;e=walker.GetParent(e);}
            }catch{}
            return new {window=described,clicked=false,name=name,kind=kind};
        }
        object rawSelect;if(request.TryGetValue("how",out rawSelect)&&(rawSelect as string)=="select")return SelectBetween(request,at,window,described);
        Point back;bool had=GetCursorPos(out back);
        if(!SetCursorPos(at.X,at.Y))throw new Failure("pointer","Windows did not move the pointer.");
        SideEffectStarted=true;
        object rawHow;string how=request.TryGetValue("how",out rawHow)?rawHow as string:null;
        if(how=="drag"){
            object rtx,rty;if(!request.TryGetValue("toX",out rtx)||!request.TryGetValue("toY",out rty)||!(rtx is int)||!(rty is int)){if(had)SetCursorPos(back.X,back.Y);throw new Failure("request","Invalid drag.");}
            var to=new Point{X=(int)rtx,Y=(int)rty};IntPtr over=GetAncestor(WindowFromPoint(to),2);if(over!=window&&!IsPopupOf(over,window)){if(had)SetCursorPos(back.X,back.Y);throw new Failure("covered","Something is covering where it would land, so nothing was dragged.");}
            mouse_event(0x0002,0,0,0,UIntPtr.Zero);
            for(int i=1;i<=12;i++){Thread.Sleep(16);SetCursorPos(at.X+(to.X-at.X)*i/12,at.Y+(to.Y-at.Y)*i/12);mouse_event(0x0001,0,0,0,UIntPtr.Zero);}
            Thread.Sleep(80);mouse_event(0x0004,0,0,0,UIntPtr.Zero);
        }
        else if(how=="right"){mouse_event(0x0008,0,0,0,UIntPtr.Zero);mouse_event(0x0010,0,0,0,UIntPtr.Zero);}
        else{mouse_event(0x0002,0,0,0,UIntPtr.Zero);mouse_event(0x0004,0,0,0,UIntPtr.Zero);if(how=="double"){Thread.Sleep(60);mouse_event(0x0002,0,0,0,UIntPtr.Zero);mouse_event(0x0004,0,0,0,UIntPtr.Zero);}}
        Thread.Sleep(40);if(had)SetCursorPos(back.X,back.Y);
        return new {window=described,clicked=true};
    }

    static object Execute(Dictionary<string,object> request){
        string action=Str(request,"action",24);
        if(action=="probe-app")return ProbeApp(request);
        if(action=="locate-app")return LocateApp(request);
        if(action=="launch-package")return LaunchPackage(request);
        if(action=="version")return new { protocol=1,platform="windows-x64",capabilities=new[]{"windows","geometry","focus","position","app-registration","app-launch","read","controls","click-front","click-point","list-front","context-front","seek-text","select-text"} };
        if(action=="display"){var display=ActiveDisplay();return new { device=display.Device,workArea=Bounds(display.Work) };}
        if(action=="foreground")return new { window=Describe(Front(),true) };
        if(action=="click-front")return ClickFront(request);
        if(action=="click-point")return ClickPoint(request);
        if(action=="list-front")return ListFront(request);
        if(action=="context-front")return ContextFront(request);
        if(action=="seek-text")return SeekText(request);
        if(action=="select-text")return SelectText(request);
        if(action=="point")return PointElement(request);
        if(action=="watch-clicks")return WatchClicks(request);
        if(action=="check"){
            object supplied;if(!request.TryGetValue("windows",out supplied))throw new Failure("request","Choose connected windows to check.");var entries=supplied as object[];if(entries==null||entries.Length>12)throw new Failure("request","Too many connected windows.");var results=new List<object>();
            foreach(object entry in entries){var item=Obj(entry);string id=Str(item,"id",36);Guid parsed;if(!Guid.TryParse(id,out parsed))throw new Failure("request","Invalid window connection.");try{var checkTarget=Obj(item["target"]);var checkedWindow=Verify(checkTarget);if(GetProp(Handle(checkTarget),Property(item))!=new IntPtr(1))throw new Failure("expired","Window access ended.");results.Add(new {id=id,available=true,window=checkedWindow});}catch{results.Add(new {id=id,available=false});}}
            return new {windows=results};
        }
        if(action=="windows"){
            var list=new List<object>();EnumWindows(delegate(IntPtr hwnd,IntPtr data){try{list.Add(Describe(hwnd));}catch{}return list.Count<80;},IntPtr.Zero);return new { windows=list };
        }
        if(action!="bind"&&action!="inspect"&&action!="read"&&action!="act"&&action!="focus"&&action!="position"&&action!="release")throw new Failure("request","Unsupported desktop action.");
        object raw;if(!request.TryGetValue("target",out raw))throw new Failure("request","Choose a current window.");var target=Obj(raw);IntPtr window=Handle(target);string prop=Property(request);
        if(action=="release"){
            if(!IsWindow(window))return new { released=true };try{Verify(target);}catch{return new { released=false };}if(GetProp(window,prop)==new IntPtr(1))RemoveProp(window,prop);return new { released=GetProp(window,prop)==IntPtr.Zero };
        }
        var before=Verify(target);
        if(action=="bind"){if(!SetProp(window,prop,new IntPtr(1)))throw new Failure("permission","Windows did not allow access to this window. Elevated or protected windows may need a different permission level.");return new { window=before,bound=GetProp(window,prop)==new IntPtr(1) };}
        if(GetProp(window,prop)!=new IntPtr(1))throw new Failure("expired","This window was closed or its access ended. Choose it again.");
        if(action=="inspect")return new { window=before };
        if(action=="read"){var contents=ReadWindow(window);Verify(target);return new { window=Describe(window),contents=contents };}
        if(action=="act")return ActWindow(window,request);
        if(action=="focus"){
            SideEffectStarted=true;if(IsIconic(window))ShowWindowAsync(window,9);SetForegroundWindow(window);Wait(()=>Front()==window,"Windows needs a click in Talby before this window can be brought forward.",true,"focus_denied");Verify(target);return new { window=Describe(window),focused=true };
        }
        string position=Str(request,"position",12);if(position!="left"&&position!="right"&&position!="center"&&position!="maximize")throw new Failure("request","Choose left, right, center or maximize.");
        if(!(bool)before["resizable"])throw new Failure("fixed_size","This window does not allow resizing.");
        MonitorInfo monitor=request.ContainsKey("display")?NamedDisplay(Str(request,"display",32)):Monitor(MonitorFromWindow(window,2));Rect work=monitor.Work;
        if(work.Right-work.Left<480||work.Bottom-work.Top<320)throw new Failure("display","The display work area is too small for this layout.");
        // Restore before measuring invisible resize borders. No input injection,
        // foreground-lock override, topmost flag, shell, UIA click or text entry.
        if(IsZoomed(window)||IsIconic(window)){SideEffectStarted=true;ShowWindowAsync(window,4);Wait(()=>!IsZoomed(window)&&!IsIconic(window),"The window did not restore before positioning.",true);}
        Verify(target);if(GetProp(window,prop)!=new IntPtr(1))throw new Failure("expired","Window access ended before positioning.");
        Rect expected=work;int width=work.Right-work.Left,height=work.Bottom-work.Top;
        if(position=="left")expected.Right=work.Left+width/2;
        if(position=="right")expected.Left=work.Left+width/2;
        if(position=="center"){int w=Math.Max(480,width*2/3),h=Math.Max(320,height*4/5);expected.Left=work.Left+(width-w)/2;expected.Right=expected.Left+w;expected.Top=work.Top+(height-h)/2;expected.Bottom=expected.Top+h;}
        Rect outer;if(!GetWindowRect(window,out outer))throw new Failure("window","The window bounds are unavailable.");Rect frame=Frame(window);
        int left=frame.Left-outer.Left,top=frame.Top-outer.Top,right=outer.Right-frame.Right,bottom=outer.Bottom-frame.Bottom;
        SideEffectStarted=true;if(!SetWindowPos(window,IntPtr.Zero,expected.Left-left,expected.Top-top,expected.Right-expected.Left+left+right,expected.Bottom-expected.Top+top+bottom,0x4014))throw new Failure("position","Windows rejected the requested window position.",true);
        Wait(()=>IsWindow(window)&&Near(Frame(window),expected),"The application did not accept the requested size. Its position may have changed; check the window.",true);Verify(target);
        if(position=="maximize"){ShowWindowAsync(window,3);Wait(()=>IsZoomed(window),"The application did not enter the maximized state.",true);Verify(target);}
        return new { window=Describe(window),position=position,verified=true,display=monitor.Device,workArea=Bounds(work),expected=Bounds(expected) };
    }
    // One request in, one JSON reply out. Shared by the one-shot mode and the serve loop.
    static string Answer(string input){
        SideEffectStarted=false;
        try{if(input.Length>MaxInput)throw new Failure("request","Desktop request is too large.");
            var result=Execute(Obj(Json.DeserializeObject(input)));return Json.Serialize(new { ok=true,data=result });}
        catch(Failure error){return Json.Serialize(new { ok=false,error=new { code=error.Code,message=error.Message,mayHaveRun=error.MayHaveRun||SideEffectStarted } });}
        catch{return Json.Serialize(new { ok=false,error=new { code="unavailable",message="This Windows window operation is unavailable. Choose the window again.",mayHaveRun=SideEffectStarted } });}
    }
    [STAThread]
    public static int Main(string[] args){
        Console.InputEncoding=new UTF8Encoding(false);Console.OutputEncoding=new UTF8Encoding(false);
        // --serve: stay running and answer one request per line (JSON never contains a raw newline),
        // so Talby pays .NET and UI Automation start-up once instead of on every window action.
        if(args.Length==1&&args[0]=="--serve"){
            // Answer one version request before reading stdin, so the JSON and dispatch code is compiled
            // while the person is still speaking and the first real request is as quick as the rest.
            Answer("{\"action\":\"version\"}");
            // The same for UI Automation, which is slow to load the first time ("What's this?"). Only the empty desktop is
            // asked: asking an app would switch on its accessibility mode, which costs that app speed for nothing.
            new Thread(()=>{try{var kind=AutomationElement.RootElement.Current.ControlType;var walker=TreeWalker.ControlViewWalker;var value=ValuePattern.Pattern;}catch{}}){IsBackground=true}.Start();
            var output=Console.Out;string line;
            while((line=Console.In.ReadLine())!=null){if(line.Length==0)continue;output.Write(Answer(line));output.Write("\n");output.Flush();}
            return 0;
        }
        var input=new StringBuilder();var buffer=new char[1024];int count;
        while((count=Console.In.Read(buffer,0,buffer.Length))>0){input.Append(buffer,0,count);if(input.Length>MaxInput)break;}
        var reply=Answer(input.ToString());Console.Write(reply);return reply.StartsWith("{\"ok\":true")?0:2;
    }
}
