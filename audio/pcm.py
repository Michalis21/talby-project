"""Talby's PCM-only audio adapter. No FFmpeg, media codecs or network decoding.
Live input is mono PCM16; fixtures may be uncompressed 8/16/32-bit WAV.
"""
import wave
from pathlib import Path
import numpy as np

class PCMResampler:
    """Stateful low-pass FIR plus fractional sample interpolation.
    Retains filter history and sampling phase across callback boundaries.
    """
    def __init__(self, input_rate, output_rate=16000):
        if not 8000 <= input_rate <= 192000 or not 8000 <= output_rate <= 192000:
            raise ValueError("Unsupported PCM sample rate")
        self.input_rate,self.output_rate=input_rate,output_rate
        self.ratio=input_rate/output_rate
        cutoff=.45*min(1,output_rate/input_rate)
        offsets=np.arange(63)-31
        self.kernel=2*cutoff*np.sinc(2*cutoff*offsets)*np.hamming(63)
        self.kernel/=self.kernel.sum()
        self.history=np.zeros(62,dtype=np.float64)
        self.total=0
        self.position=0.
        self.previous=0.

    def process(self, raw):
        if self.input_rate==self.output_rate:return raw
        source=np.frombuffer(raw,dtype='<i2').astype(np.float64)
        if not source.size:return b''
        joined=np.concatenate([self.history,source]);self.history=joined[-62:]
        filtered=np.convolve(joined,self.kernel,mode='valid')
        available=self.total+len(filtered)-1
        count=max(0,int(np.floor((available-self.position)/self.ratio+1e-9))+1)
        positions=self.position+np.arange(count)*self.ratio
        samples=np.concatenate([[self.previous],filtered])
        output=np.interp(positions-self.total+1,np.arange(len(samples)),samples)
        self.position+=count*self.ratio
        self.total+=len(filtered);self.previous=filtered[-1]
        return np.rint(output).clip(-32768,32767).astype('<i2').tobytes()

def decode_audio(input_file,sampling_rate=16000,split_stereo=False):
    with wave.open(str(input_file) if isinstance(input_file,(str,Path)) else input_file,'rb') as source:
        channels,width,rate=source.getnchannels(),source.getsampwidth(),source.getframerate()
        if source.getcomptype()!='NONE' or width not in (1,2,4) or channels not in (1,2):
            raise ValueError('Talby supports uncompressed mono/stereo PCM WAV only')
        raw=source.readframes(source.getnframes())
    if width==1:audio=(np.frombuffer(raw,dtype=np.uint8).astype(np.float32)-128)/128
    else:audio=np.frombuffer(raw,dtype='<i2' if width==2 else '<i4').astype(np.float32)/(32768 if width==2 else 2147483648)
    audio=audio.reshape(-1,channels)
    def channel(values):
        pcm=np.rint(values*32767).clip(-32768,32767).astype('<i2').tobytes()
        return np.frombuffer(PCMResampler(rate,sampling_rate).process(pcm),dtype='<i2').astype(np.float32)/32768
    if split_stereo:
        return channel(audio[:,0]),channel(audio[:,-1])
    return channel(audio.mean(axis=1))

def pad_or_trim(array,length=3000,*,axis=-1):
    if array.shape[axis]>length:
        slices=[slice(None)]*array.ndim;slices[axis]=slice(0,length);return array[tuple(slices)]
    if array.shape[axis]<length:
        widths=[(0,0)]*array.ndim;widths[axis]=(0,length-array.shape[axis]);return np.pad(array,widths)
    return array
