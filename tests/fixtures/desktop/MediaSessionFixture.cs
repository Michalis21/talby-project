// Test-only media player. Never included in Talby's desktop resources.
// It registers a Windows media session (the one Windows shows in its volume flyout) with a
// three-track queue and answers Play, Pause, Next, Previous and Stop like a real player, without
// needing a sound card. Talby's live check controls it and reads the state back from Windows.
// Usage: TalbyMediaFixture.exe [seconds-to-live]
using System;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Threading;
using Windows.Foundation;
using Windows.Media;
using Windows.Media.Playback;
class MediaSessionFixture {
    static readonly string[] Titles={"Fixture Song","Second Song","Third Song"};
    static int track;
    static SystemMediaTransportControls controls;
    static void Show(){
        var u=controls.DisplayUpdater;u.Type=MediaPlaybackType.Music;
        u.MusicProperties.Title=Titles[track];u.MusicProperties.Artist="Talby Fixture";u.MusicProperties.AlbumTitle="Live check";u.Update();
    }
    static int Main(string[] args){
        int seconds=600;if(args.Length>0)int.TryParse(args[0],out seconds);
        var player=new MediaPlayer();player.CommandManager.IsEnabled=false;
        controls=player.SystemMediaTransportControls;controls.IsEnabled=true;
        controls.IsPlayEnabled=true;controls.IsPauseEnabled=true;controls.IsNextEnabled=true;controls.IsPreviousEnabled=true;controls.IsStopEnabled=true;
        Show();controls.PlaybackStatus=MediaPlaybackStatus.Playing;
                TypedEventHandler<SystemMediaTransportControls,SystemMediaTransportControlsButtonPressedEventArgs> pressed=(sender,e)=>{
            switch(e.Button){
                case SystemMediaTransportControlsButton.Play:controls.PlaybackStatus=MediaPlaybackStatus.Playing;break;
                case SystemMediaTransportControlsButton.Pause:controls.PlaybackStatus=MediaPlaybackStatus.Paused;break;
                case SystemMediaTransportControlsButton.Stop:controls.PlaybackStatus=MediaPlaybackStatus.Stopped;break;
                case SystemMediaTransportControlsButton.Next:track=(track+1)%Titles.Length;Show();break;
                case SystemMediaTransportControlsButton.Previous:track=(track+Titles.Length-1)%Titles.Length;Show();break;
            }
            Console.WriteLine("button "+e.Button+" -> "+controls.PlaybackStatus+" "+Titles[track]);
        };
        // The add/remove accessors can't be named in C# 5, so bind them through reflection and hand them to the marshaller.
        var ev=typeof(SystemMediaTransportControls).GetEvent("ButtonPressed");
        var add=(Func<TypedEventHandler<SystemMediaTransportControls,SystemMediaTransportControlsButtonPressedEventArgs>,EventRegistrationToken>)
            Delegate.CreateDelegate(typeof(Func<TypedEventHandler<SystemMediaTransportControls,SystemMediaTransportControlsButtonPressedEventArgs>,EventRegistrationToken>),controls,ev.GetAddMethod());
        var remove=(Action<EventRegistrationToken>)Delegate.CreateDelegate(typeof(Action<EventRegistrationToken>),controls,ev.GetRemoveMethod());
        WindowsRuntimeMarshal.AddEventHandler(add,remove,pressed);
        Console.WriteLine("ready");
        Thread.Sleep(Math.Max(5,Math.Min(seconds,3600))*1000);
        GC.KeepAlive(player);return 0;
    }
}
