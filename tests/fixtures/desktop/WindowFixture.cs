// Test-only Windows Forms app. Never included in Talby's desktop resources.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using System.Drawing;
class WindowFixture {
    class QuietForm:Form { protected override bool ShowWithoutActivation { get { return true; } } }
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int Left,Top,Right,Bottom; }
    [DllImport("dwmapi.dll",EntryPoint="DwmGetWindowAttribute")] static extern int DwmFrame(IntPtr hwnd,int attribute,out Rect value,int size);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd,out Rect rect);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    delegate int PropCallback(IntPtr hwnd,IntPtr name,IntPtr data,IntPtr parameter);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int EnumPropsEx(IntPtr hwnd,PropCallback callback,IntPtr parameter);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr RemoveProp(IntPtr hwnd,string name);
    static JavaScriptSerializer json=new JavaScriptSerializer();static Form one,two;static bool closeTwo;
    static object State(Form form){if(form.IsDisposed)return new {closed=true};Rect r;if(DwmFrame(form.Handle,9,out r,16)!=0)GetWindowRect(form.Handle,out r);return new {closed=false,handle=form.Handle.ToInt64().ToString("X"),bounds=new {x=r.Left,y=r.Top,width=r.Right-r.Left,height=r.Bottom-r.Top},maximized=form.WindowState==FormWindowState.Maximized};}
    static void Write(object result){Console.WriteLine(json.Serialize(result));}
    [STAThread] static int Main(string[] args){
        Console.InputEncoding=new UTF8Encoding(false);Console.OutputEncoding=new UTF8Encoding(false);string prefix=args[0];Application.EnableVisualStyles();
        one=new QuietForm {Text=prefix+" one Καλημέρα",StartPosition=FormStartPosition.Manual,Location=new Point(80,100),Size=new Size(580,400),MinimumSize=new Size(180,160)};
        two=new QuietForm {Text=prefix+" two",StartPosition=FormStartPosition.Manual,Location=new Point(160,170),Size=new Size(580,400),MinimumSize=new Size(180,160)};
        one.LocationChanged+=(s,e)=>{if(closeTwo&&!two.IsDisposed)two.Close();};one.SizeChanged+=(s,e)=>{if(closeTwo&&!two.IsDisposed)two.Close();};
        var save=new Button {Text="Save draft",Location=new Point(20,20),Size=new Size(140,32)};save.Click+=(s,e)=>{if(one.Controls.Find("draftSaved",false).Length==0)one.Controls.Add(new Label {Name="draftSaved",Text="Draft saved",Location=new Point(20,64),AutoSize=true});};one.Controls.Add(save);
        one.Show();two.Show();Write(new {ready=true});
        var input=new Thread(()=>{string line;while((line=Console.ReadLine())!=null){string received=line;Form host=!one.IsDisposed?one:two;if(host.IsDisposed)return;host.BeginInvoke(new Action(()=>{try{var packet=json.Deserialize<Dictionary<string,object>>(received);string action=(string)packet["action"];if(action=="showPointTarget")one.TopMost=true;else if(action=="restorePointTarget")one.TopMost=false;else if(action=="closeOne")one.Close();else if(action=="fixedTwo")two.FormBorderStyle=FormBorderStyle.FixedSingle;else if(action=="closeTwoOnMove")closeTwo=true;else if(action=="clearMarkersOne"){var names=new List<string>();EnumPropsEx(one.Handle,delegate(IntPtr hwnd,IntPtr n,IntPtr data,IntPtr param){if(n.ToInt64()>65535){string name=Marshal.PtrToStringUni(n);if(name.StartsWith("Talby.Window.",StringComparison.Ordinal))names.Add(name);}return 1;},IntPtr.Zero);foreach(string name in names)RemoveProp(one.Handle,name);}Write(new {one=State(one),two=State(two),foregroundIsOne=!one.IsDisposed&&GetForegroundWindow()==one.Handle});}catch{Write(new {error="fixture command failed"});}}));}});input.IsBackground=true;input.Start();Application.Run(new ApplicationContext());return 0;
    }
}
