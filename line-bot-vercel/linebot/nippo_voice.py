"""日報アプリ：🎤で録音した声を、AI（Gemini）で文字にする。

iPadのホーム画面から開いた日報アプリでは、ブラウザの音声認識（webkitSpeechRecognition）が動かないことがあるので、
アプリで録音した音（WAV・16kHz・モノラル）をここに送って文字にする。音は保存しない（Geminiに通すだけ）。
"""
import base64
import binascii

from . import gemini_client

MAX_B64 = 4_000_000  # 約3MB（16kHzモノラルで1分半ほど）。Vercelの受け取れる大きさ（4.5MB）より小さく

SYSTEM = """あなたは飲食店のスタッフが話した日報のメモを、文字に書き起こす係です。
渡された音声を、日本語でそのまま書き起こしてください。

ルール：
- 話した内容だけを書く。説明・前置き・かぎかっこ・記号での装飾は付けない。
- 句読点（、。）を適切に付ける。数字はアラビア数字（3組、20時半など）。
- 「えー」「あの」などのつなぎ言葉は取ってよい。内容は足さない・変えない。
- 何も話していない・聞き取れないときは、空の文字列（何も書かない）を返す。"""


def transcribe(audio_b64, mime='audio/wav', api_key=None):
    audio_b64 = (audio_b64 or '').strip()
    if not audio_b64:
        return {'ok': False, 'error': '音声がありません'}
    if len(audio_b64) > MAX_B64:
        return {'ok': False, 'error': '録音が長すぎます（1分半まで）'}
    try:
        base64.b64decode(audio_b64[:4000], validate=True)
    except (binascii.Error, ValueError):
        return {'ok': False, 'error': '音声の形が読めません'}
    if mime not in ('audio/wav', 'audio/mp4', 'audio/aac', 'audio/webm', 'audio/ogg', 'audio/mpeg'):
        mime = 'audio/wav'
    parts = [{'inline_data': {'mime_type': mime, 'data': audio_b64}}, {'text': 'この音声を書き起こしてください。'}]
    out = gemini_client.call_gemini(SYSTEM, parts, max_tokens=2000, retries=1, api_key=api_key)
    if out is None:
        return {'ok': False, 'error': '文字にできませんでした' + (f'（{gemini_client.LAST_ERROR[:80]}）' if gemini_client.LAST_ERROR else '')}
    return {'ok': True, 'text': out.strip()}
