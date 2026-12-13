"""Build-time voice rendering, piper-tts 1.9.1 + vi_VN-vais1000-medium."""
import sys
import wave
from piper_tts import PiperVoice, SynthesisConfig

voice = PiperVoice.load(sys.argv[1])
phrases = ['Xin chào', 'Cảm ơn', 'Tạm biệt', 'Tôi xin lỗi', 'Bao nhiêu tiền',
           'Đắt quá', 'Tôi không hiểu', 'Khỏe không', 'Tôi tên là', 'Không', 'Đúng', 'Rẻ']
for i, phrase in enumerate(phrases, 1):
    single = ' ' not in phrase
    line = (phrase + ', ' + phrase if single else phrase) + '.'
    config = SynthesisConfig(length_scale=1.8 if single else 1.48)
    with wave.open(f'public/audio/vi{i}.wav', 'wb') as f:
        f.setparams((1, 2, 22050, 0, 'NONE', 'not compressed'))
        f.writeframes(bytes(6000))
        for frame in voice.synthesize(line, syn_config=config):
            f.writeframes(frame.audio_int16_bytes)
        f.writeframes(bytes(8000))
