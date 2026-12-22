// Test-only media player for the live media check (scripts/media-live-check.cjs). It shares a
// three-song playlist with Windows' media flyout exactly as a real player does (System Media
// Transport Controls), answers Play, Pause, Stop, Next and Previous, and writes every button
// Windows delivered to stdout as one JSON line, so the check can confirm independently what the
// player received. It plays no audio, so it works on machines without speakers. Never shipped.
using System;
using System.Threading;
using Windows.Media;
using Windows.Media.Playback;

static class MediaFixture {
    static readonly string[] Songs = { "Talby Test Song One", "Talby Test Song Two", "Talby Test Song Three" };
    static int index;
    static SystemMediaTransportControls smtc;
    static readonly object gate = new object();

    static void Show(MediaPlaybackStatus status) {
        smtc.PlaybackStatus = status;
        var d = smtc.DisplayUpdater;
        d.Type = MediaPlaybackType.Music;
        d.MusicProperties.Title = Songs[index];
        d.MusicProperties.Artist = "Talby Fixture Band";
        d.MusicProperties.AlbumTitle = "Talby Fixture Album";
        d.Update();
        Timeline();
    }
    // A ten-minute song whose place moves with the clock while it plays, reported the way real players do.
    static TimeSpan place = TimeSpan.FromMinutes(5);
    static void Timeline() {
        smtc.UpdateTimelineProperties(new SystemMediaTransportControlsTimelineProperties {
            StartTime = TimeSpan.Zero, MinSeekTime = TimeSpan.Zero, Position = place,
            EndTime = TimeSpan.FromMinutes(10), MaxSeekTime = TimeSpan.FromMinutes(10)
        });
    }
    static void Log(string button) {
        Console.WriteLine("{\"button\":\"" + button + "\",\"title\":\"" + Songs[index] + "\",\"status\":\"" + smtc.PlaybackStatus + "\"}");
        Console.Out.Flush();
    }
    static int Main() {
        var player = new MediaPlayer();
        player.CommandManager.IsEnabled = false; // this fixture answers the buttons itself
        smtc = player.SystemMediaTransportControls;
        smtc.IsEnabled = true;
        smtc.IsPlayEnabled = true; smtc.IsPauseEnabled = true; smtc.IsStopEnabled = true;
        smtc.IsNextEnabled = true; smtc.IsPreviousEnabled = true;
        smtc.ButtonPressed += (sender, args) => {
            lock (gate) {
                var button = args.Button;
                if (button == SystemMediaTransportControlsButton.Play) Show(MediaPlaybackStatus.Playing);
                else if (button == SystemMediaTransportControlsButton.Pause) Show(MediaPlaybackStatus.Paused);
                else if (button == SystemMediaTransportControlsButton.Stop) Show(MediaPlaybackStatus.Stopped);
                else if (button == SystemMediaTransportControlsButton.Next) { index = Math.Min(index + 1, Songs.Length - 1); Show(MediaPlaybackStatus.Playing); }
                else if (button == SystemMediaTransportControlsButton.Previous) { index = Math.Max(index - 1, 0); Show(MediaPlaybackStatus.Playing); }
                Log(button.ToString());
            }
        };
        smtc.PlaybackPositionChangeRequested += (sender, args) => {
            lock (gate) { place = args.RequestedPlaybackPosition; Timeline(); Log("Seek:" + (long)place.TotalSeconds); }
        };
        // Shuffle and repeat, offered the way Spotify does.
        smtc.ShuffleEnabled = false; smtc.AutoRepeatMode = MediaPlaybackAutoRepeatMode.None;
        smtc.ShuffleEnabledChangeRequested += (sender, args) => {
            lock (gate) { smtc.ShuffleEnabled = args.RequestedShuffleEnabled; Log("Shuffle:" + args.RequestedShuffleEnabled); }
        };
        smtc.AutoRepeatModeChangeRequested += (sender, args) => {
            lock (gate) { smtc.AutoRepeatMode = args.RequestedAutoRepeatMode; Log("Repeat:" + args.RequestedAutoRepeatMode); }
        };
        lock (gate) { Show(MediaPlaybackStatus.Playing); Log("Started"); }
        // Ends when the check closes stdin, or after ten minutes at most.
        var done = new ManualResetEvent(false);
        new Thread(() => { try { while (Console.In.ReadLine() != null) { } } catch { } done.Set(); }) { IsBackground = true }.Start();
        done.WaitOne(TimeSpan.FromMinutes(10));
        GC.KeepAlive(player);
        return 0;
    }
}
