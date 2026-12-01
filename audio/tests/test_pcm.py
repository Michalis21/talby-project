import numpy as np
import pytest

from conftest import dominant_frequency, pcm16, tone, write_wav
from pcm import PCMResampler, decode_audio, pad_or_trim


def run(resampler, raw, chunk_bytes):
    return b"".join(resampler.process(raw[i:i + chunk_bytes]) for i in range(0, len(raw), chunk_bytes))


def samples(raw):
    return np.frombuffer(raw, dtype="<i2").astype(np.float64) / 32768


class TestResampler:
    @pytest.mark.parametrize("rate", [7999, 192001])
    def test_rejects_unsupported_rates(self, rate):
        with pytest.raises(ValueError):
            PCMResampler(rate)
        with pytest.raises(ValueError):
            PCMResampler(16000, rate)

    def test_same_rate_is_passthrough(self):
        raw = pcm16(tone(440, 0.1, 16000))
        assert PCMResampler(16000).process(raw) is raw

    def test_empty_block(self):
        assert PCMResampler(48000).process(b"") == b""

    @pytest.mark.parametrize("rate", [8000, 22050, 44100, 48000, 96000])
    def test_output_length_and_pitch(self, rate):
        out = samples(PCMResampler(rate).process(pcm16(tone(440, 1.0, rate))))
        assert abs(len(out) - 16000) <= 2
        assert dominant_frequency(out, 16000) == pytest.approx(440, abs=3)

    def test_level_is_preserved_in_passband(self):
        out = samples(PCMResampler(48000).process(pcm16(tone(1000, 1.0, 48000, amplitude=0.5))))
        rms = np.sqrt(np.mean(out[1000:-1000] ** 2))
        assert rms == pytest.approx(0.5 / np.sqrt(2), rel=0.03)

    @pytest.mark.parametrize("rate,frequency", [(48000, 12000), (44100, 15000)])
    def test_content_above_new_nyquist_is_removed(self, rate, frequency):
        out = samples(PCMResampler(rate).process(pcm16(tone(frequency, 1.0, rate, amplitude=0.5))))
        assert np.sqrt(np.mean(out[1000:-1000] ** 2)) < 0.01

    @pytest.mark.parametrize("rate", [44100, 48000, 8000])
    @pytest.mark.parametrize("chunk_frames", [1, 7, 160, 441, 1024, 4801])
    def test_chunked_stream_matches_single_block(self, rate, chunk_frames):
        raw = pcm16(tone(523, 0.5, rate) + tone(97, 0.5, rate, amplitude=0.2))
        whole = samples(PCMResampler(rate).process(raw))
        chunked = samples(run(PCMResampler(rate), raw, chunk_frames * 2))
        assert len(chunked) == len(whole)
        assert np.max(np.abs(chunked - whole)) <= 1 / 32768

    def test_full_scale_input_does_not_wrap(self):
        square = np.sign(np.sin(2 * np.pi * 200 * np.arange(24000) / 48000 + 1e-9))
        out = samples(PCMResampler(48000).process(pcm16(square)))
        # 200 Hz at 16 kHz: 80 samples per period. Mid-points of each half must keep their sign.
        centres = np.arange(1, len(out) // 80 - 1) * 80
        assert np.all(out[centres + 20] > 0.5) and np.all(out[centres + 60] < -0.5)

    def test_total_length_over_many_callbacks_does_not_drift(self):
        resampler, produced = PCMResampler(44100), 0
        for _ in range(100):  # 100 callbacks of 10 ms
            produced += len(resampler.process(pcm16(tone(300, 0.01, 44100)))) // 2
        assert abs(produced - 16000) <= 2


class TestDecodeAudio:
    @pytest.mark.parametrize("width", [1, 2, 4])
    def test_mono_widths(self, tmp_path, width):
        path = write_wav(tmp_path / "a.wav", tone(440, 0.5, 16000, amplitude=0.5), 16000, width)
        audio = decode_audio(path)
        assert audio.dtype == np.float32 and len(audio) == 8000
        assert np.max(np.abs(audio)) == pytest.approx(0.5, abs=0.02)
        assert dominant_frequency(audio, 16000) == pytest.approx(440, abs=3)

    def test_resamples_to_target(self, tmp_path):
        audio = decode_audio(write_wav(tmp_path / "a.wav", tone(440, 1.0, 44100), 44100))
        assert abs(len(audio) - 16000) <= 2

    def test_stereo_is_mixed_or_split(self, tmp_path):
        left, right = tone(440, 0.5, 16000), tone(880, 0.5, 16000)
        path = write_wav(tmp_path / "s.wav", np.hstack([left, right]), 16000)
        mixed = decode_audio(path)
        a, b = decode_audio(path, split_stereo=True)
        assert len(mixed) == len(a) == len(b) == 8000
        assert dominant_frequency(a, 16000) == pytest.approx(440, abs=3)
        assert dominant_frequency(b, 16000) == pytest.approx(880, abs=3)

    def test_accepts_file_object(self, tmp_path):
        path = write_wav(tmp_path / "a.wav", tone(440, 0.1, 16000), 16000)
        with open(path, "rb") as stream:
            assert len(decode_audio(stream)) == 1600

    def test_rejects_24_bit(self, tmp_path):
        with pytest.raises(ValueError):
            decode_audio(write_wav(tmp_path / "a.wav", tone(440, 0.1, 16000), 16000, width=3))

    def test_rejects_more_than_two_channels(self, tmp_path):
        with pytest.raises(ValueError):
            decode_audio(write_wav(tmp_path / "a.wav", tone(440, 0.1, 16000, channels=3), 16000))


def test_pad_or_trim():
    assert pad_or_trim(np.ones(5), 3).tolist() == [1, 1, 1]
    assert pad_or_trim(np.ones(2), 4).tolist() == [1, 1, 0, 0]
    assert pad_or_trim(np.ones((2, 5)), 3).shape == (2, 3)
    assert pad_or_trim(np.ones((5, 2)), 3, axis=0).shape == (3, 2)
    same = np.ones(3)
    assert pad_or_trim(same, 3) is same
