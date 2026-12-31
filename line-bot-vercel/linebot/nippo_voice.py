"""日報アプリ：🎤で録音した声を、AI（Gemini）で文字にする。

iPadのホーム画面から開いた日報アプリでは、ブラウザの音声認識（webkitSpeechRecognition）が動かないことがあるので、
アプリで録音した音（WAV・16kHz・モノラル）をここに送って文字にする。音は保存しない（Geminiに通すだけ）。
"""
import base64
import binascii

from . import gemini_client

MAX_B64 = 4_000_000  # 約3MB（16kHzモノラルで1分半ほど）。Vercelの受け取れる大きさ（4.5MB）より小さく

SYSTEM = """あなたは音声の書き起こし係です。渡された音声に含まれる、人が話した日本語の言葉だけを、そのまま文字にします。

ルール：
- 音声の中で実際に話された言葉だけを書く。聞こえない内容を想像して書くことは絶対にしない。
- 人の話し声が入っていない（無音・雑音・機械の音・音楽だけ）、または聞き取れないときは、NONE とだけ返す。
- 説明・前置き・かぎかっこ・記号での装飾は付けない。句読点（、。）は付ける。
- 「えー」「あの」などのつなぎ言葉は取ってよい。それ以外は足さない・変えない・要約しない。"""

# うなぎ店でよく出る言葉（12/22）。似た音の別の言葉（例：「白焼き」→「城焼き」）に間違えないように教える
WORDS = ('うな重（並・上・特上）、ひつまぶし（並・上・特上）、白焼き、蒲焼き、うざく、う巻き、肝吸い、肝焼き、コース、日本酒、ハイボール、'
         'テイクアウト、出前、直前電話、新規、リピーター、常連、通りがかり、看板、チラシ、口コミ、グーグル、インスタ、スレッズ、'
         'インバウンド、組、名、客単価、満席、完売、六本木、黒船')
WORDS_RULE = f"""
- 飲食店（うなぎ店）のスタッフの話です。次の言葉がよく出ます。音が合うときはこの表記で書く。音声に無ければ書かない：{WORDS}"""

# 録音を止めたあとの1回（全体）：話した内容を、日報に書ける文に軽く整える
TIDY_RULE = """
- 話し言葉を、日報にそのまま書ける読みやすい文に軽く整える：つなぎ言葉・言い直し・同じ言葉のくり返しを取り、句読点を付け、明らかな言い間違いだけ直す。
- 話した内容は足さない・削らない・要約しない・順番を変えない。敬語にしすぎない。"""


def transcribe(audio_b64, mime='audio/wav', api_key=None, final=False):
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
    parts = [{'inline_data': {'mime_type': mime, 'data': audio_b64}}, {'text': 'この音声で話されている言葉を書き起こしてください。話し声が無ければ NONE とだけ返してください。'}]
    out = gemini_client.call_gemini(SYSTEM + WORDS_RULE + (TIDY_RULE if final else ''), parts, max_tokens=2000, retries=1, api_key=api_key, temperature=0)
    if out is None:
        return {'ok': False, 'error': '文字にできませんでした' + (f'（{gemini_client.LAST_ERROR[:80]}）' if gemini_client.LAST_ERROR else '')}
    text = out.strip()
    if text.strip('。. 　').upper() in ('NONE', '') or text.startswith('NONE'):
        text = ''  # 話し声が無い（作り話を入れないため、空で返す）
    return {'ok': True, 'text': text}
