// A program that hums quietly until its input closes. The live sound check builds it under the names of real apps
// (Spotify.exe, vlc.exe) so Windows' volume mixer lists them like the real ones.
using System;
using System.IO;
using System.Media;
internal static class SoundFixture {
    static int Main(){
        const int rate=44100;var data=new MemoryStream();var w=new BinaryWriter(data);int bytes=rate*2;
        w.Write(new[]{'R','I','F','F'});w.Write(36+bytes);w.Write(new[]{'W','A','V','E','f','m','t',' '});w.Write(16);w.Write((short)1);w.Write((short)1);w.Write(rate);w.Write(rate*2);w.Write((short)2);w.Write((short)16);w.Write(new[]{'d','a','t','a'});w.Write(bytes);
        for(int i=0;i<rate;i++)w.Write((short)(6000*Math.Sin(2*Math.PI*220*i/rate)));
        data.Position=0;using(var player=new SoundPlayer(data)){player.PlayLooping();Console.WriteLine("playing");Console.ReadLine();player.Stop();}
        return 0;
    }
}
