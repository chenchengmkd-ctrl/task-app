"""Gemini API呼び出しとFunction Callingツール定義。Code.gs の callGemini*/AGENT_TOOLS等に相当。"""
import json
import time

import requests

from . import config


def _is_transient(err):
    """一時的なエラー（混雑・レート制限・瞬断）かどうか。リトライすれば直る類。"""
    if not err:
        return False
    return any(s in err for s in ('HTTP 429', 'HTTP 500', 'HTTP 503', 'UNAVAILABLE',
                                  'RESOURCE_EXHAUSTED', 'high demand', 'overloaded', '通信エラー'))

# 直近のGemini呼び出しが失敗した理由（HTTPステータスとレスポンス本文の先頭）。
# 呼び出し側が原因をユーザーに見せたいときに参照する（成功時はNoneに戻る）。
LAST_ERROR = None


def call_gemini_raw(system_prompt, user_text, tools=None, max_tokens=800, tool_config=None, model=None):
    """user_text は文字列、または動画等を渡す場合はparts配列（例：[{'file_data':{'file_uri':url}},{'text':'...'}]）。
    tool_config: 例えばFORCE_ANY_TOOLを渡すと、モデルが「ツールを呼ばず文章だけで済ませる」ことを禁止できる
    （AIが実行せずに「やりました」と口先だけで答えてしまう不具合の対策）。
    model: 既定は config.GEMINI_MODEL。文字起こし等で別モデルを使いたい場合に上書きする。
    """
    parts = user_text if isinstance(user_text, list) else [{'text': user_text}]
    payload = {
        'system_instruction': {'parts': [{'text': system_prompt}]},
        'contents': [{'role': 'user', 'parts': parts}],
        'generationConfig': {'maxOutputTokens': max_tokens or 800},
    }
    if tools:
        payload['tools'] = tools
        if tool_config:
            payload['tool_config'] = tool_config
    url = (
        f'https://generativelanguage.googleapis.com/v1beta/models/{model or config.GEMINI_MODEL}'
        f':generateContent?key={config.GEMINI_API_KEY}'
    )
    global LAST_ERROR
    LAST_ERROR = None
    try:
        res = requests.post(url, headers={'Content-Type': 'application/json'}, data=json.dumps(payload), timeout=55)
    except requests.RequestException as e:
        print('Gemini API request failed', e)
        LAST_ERROR = f'通信エラー: {e}'
        return None
    if res.status_code != 200:
        print('Gemini API error', res.status_code, res.text)
        LAST_ERROR = f'HTTP {res.status_code}: {res.text[:600]}'
        return None
    return res.json()


def call_gemini(system_prompt, user_text, max_tokens=800, tools=None, model=None, retries=0):
    """応答テキストを返す（失敗時はNone）。
    retries: 一時的なエラー（429/503など）のときに、数秒おいて再試行する回数。
    """
    for attempt in range(retries + 1):
        data = call_gemini_raw(system_prompt, user_text, tools, max_tokens, model=model)
        if data:
            parts = (((data.get('candidates') or [{}])[0]).get('content') or {}).get('parts') or []
            for p in parts:
                if p.get('text'):
                    return p['text']
            return None
        if attempt < retries and _is_transient(LAST_ERROR):
            time.sleep(4 + attempt * 3)
            continue
        return None
    return None


def call_gemini_with_tools(system_prompt, user_text, tools, max_tokens=800, tool_config=None):
    """レスポンス全体（functionCallを含む）を返す（失敗時はNone）。"""
    return call_gemini_raw(system_prompt, user_text, tools, max_tokens, tool_config)


# 「ツールを呼ばず文章だけで返答する」という選択肢そのものを塞ぐための設定。
# ask_agent側では文章だけの回答用に reply_with_text ツールを必ず用意しておき、
# モデルは常にいずれかのツール（操作系 or reply_with_text）を呼ばざるを得なくする。
FORCE_ANY_TOOL = {'function_calling_config': {'mode': 'ANY'}}


def extract_function_call(res):
    """レスポンスから (function_name, function_args, intro_text) を取り出す。functionCallが無ければ function_name は None。"""
    if not res:
        return None, None, None
    parts = (((res.get('candidates') or [{}])[0]).get('content') or {}).get('parts') or []
    func_part = next((p for p in parts if p.get('functionCall')), None)
    text_part = next((p for p in parts if p.get('text')), None)
    intro = text_part['text'] if text_part else ''
    if func_part:
        fc = func_part['functionCall']
        return fc.get('name'), (fc.get('args') or {}), intro
    return None, None, intro


# ============ AIエージェントが使えるツール（Gemini Function Calling形式） ============
# 見積り時間。「優先順位のダブルマトリックス」の2軸目（かかる時間）に使うので、
# タスクを追加するたびに必ず見積もらせる。詳しくは priority.py を参照。
_ESTIMATE_PARAM = {
    'type': 'STRING',
    'description': 'そのタスクが完了までにかかる見込み時間。「5分」「30分」「1時間」「半日」「1日」のように、'
                   '数字＋単位で必ず答えること。ユーザーが明示していなくても、作業内容から常識的に推定して入れること。'
                   '優先順位の判断（すぐ終わるものを先にやる）に使うため、省略しないこと。',
}

AGENT_TOOLS = [{
    'functionDeclarations': [
        {
            'name': 'propose_subtasks',
            'description': 'ユーザーが指定したタスクをより小さいサブタスクに分解して提案する。実際の追加はユーザーの確認後に行われるため、ここでは提案するだけでよい。',
            'parameters': {
                'type': 'OBJECT',
                'properties': {
                    'parent_task_title': {'type': 'STRING', 'description': '分解対象タスクのタイトル（正式なタイトル。ユーザーが一部の言葉やキーワードだけで指定していても、渡されたタスク一覧から該当するものを選び、その一覧にある通りの完全なタイトルをここに入れること）'},
                    'subtasks': {'type': 'ARRAY', 'items': {'type': 'STRING'}, 'description': '3〜5個程度の、具体的で実行しやすいサブタスクのタイトル'},
                },
                'required': ['parent_task_title', 'subtasks'],
            },
        },
        {
            'name': 'update_task_status',
            'description': 'ユーザーが「完了にして」「着手中にして」のように状態変更を明確に依頼した場合に使う。渡されたタスク一覧の中でタイトルが一意に特定できる場合のみ使うこと。どのタスクか曖昧な場合はツールを呼ばず、文章で確認すること。',
            'parameters': {
                'type': 'OBJECT',
                'properties': {
                    'task_title': {'type': 'STRING', 'description': '状態変更の対象タスクのタイトル（正式なタイトル。ユーザーが一部の言葉やキーワードだけで指定していても、渡されたタスク一覧から該当するものを選び、その一覧にある通りの完全なタイトルをここに入れること）'},
                    'new_status': {'type': 'STRING', 'enum': ['todo', 'doing', 'waiting', 'pending', 'done'], 'description': '変更後の状態。完了にする場合は done'},
                },
                'required': ['task_title', 'new_status'],
            },
        },
        {
            'name': 'delete_task',
            'description': 'ユーザーが「削除して」「消して」のようにタスクの削除を明確に依頼した場合に使う。渡されたタスク一覧の中でタイトルが一意に特定できる場合のみ使うこと。どのタスクか曖昧な場合はツールを呼ばず、文章で確認すること。',
            'parameters': {
                'type': 'OBJECT',
                'properties': {
                    'task_title': {'type': 'STRING', 'description': '削除対象タスクのタイトル（正式なタイトル。ユーザーが一部の言葉やキーワードだけで指定していても、渡されたタスク一覧から該当するものを選び、その一覧にある通りの完全なタイトルをここに入れること）'},
                },
                'required': ['task_title'],
            },
        },
        {
            'name': 'update_task_priority',
            'description': 'ユーザーが「優先度を上げて」「優先順位を高くして」のように特定タスクの優先度変更を明確に依頼した場合に使う。渡されたタスク一覧の中でタイトルが一意に特定できる場合のみ使うこと。',
            'parameters': {
                'type': 'OBJECT',
                'properties': {
                    'task_title': {'type': 'STRING', 'description': '優先度変更の対象タスクのタイトル（正式なタイトル。ユーザーが一部の言葉やキーワードだけで指定していても、渡されたタスク一覧から該当するものを選び、その一覧にある通りの完全なタイトルをここに入れること）'},
                    'new_priority': {'type': 'STRING', 'enum': ['high', 'low'], 'description': '変更後の重要度（結果への影響が大きいものだけhigh）'},
                },
                'required': ['task_title', 'new_priority'],
            },
        },
        {
            'name': 'update_task_due',
            'description': 'ユーザーが「期限を6/30にして」のように特定タスクの期限変更を明確に依頼した場合に使う。渡されたタスク一覧の中でタイトルが一意に特定できる場合のみ使うこと。',
            'parameters': {
                'type': 'OBJECT',
                'properties': {
                    'task_title': {'type': 'STRING', 'description': '期限変更の対象タスクのタイトル（正式なタイトル。ユーザーが一部の言葉やキーワードだけで指定していても、渡されたタスク一覧から該当するものを選び、その一覧にある通りの完全なタイトルをここに入れること）'},
                    'due': {'type': 'STRING', 'description': 'YYYY-MM-DD形式の新しい期限'},
                    'due_time': {'type': 'STRING', 'description': 'HH:MM形式の時刻（分かる場合のみ、無ければ省略）'},
                },
                'required': ['task_title', 'due'],
            },
        },
        {
            'name': 'update_task_title',
            'description': 'ユーザーが「〇〇を△△に書き換えて」「〇〇のタイトルを△△に変更して」のように、既存タスクの内容・タイトルそのものの変更を明確に依頼した場合に使う。渡されたタスク一覧の中でタイトルが一意に特定できる場合のみ使うこと。',
            'parameters': {
                'type': 'OBJECT',
                'properties': {
                    'task_title': {'type': 'STRING', 'description': '変更対象タスクの現在のタイトル（正式なタイトル。ユーザーが一部の言葉やキーワードだけで指定していても、渡されたタスク一覧から該当するものを選び、その一覧にある通りの完全なタイトルをここに入れること）'},
                    'new_title': {'type': 'STRING', 'description': '変更後の新しいタイトル'},
                },
                'required': ['task_title', 'new_title'],
            },
        },
        {
            'name': 'create_recurring_task',
            'description': 'ユーザーが「毎週〇曜日に〜する」「毎月〇日に〜」「毎日〜」のように、繰り返し発生するタスク（定期タスク）の新規登録を明確に依頼した場合に使う。通常の単発タスク追加とは別物で、こちらは繰り返しの予定を新しく作る場合のみ使うこと。',
            'parameters': {
                'type': 'OBJECT',
                'properties': {
                    'title': {'type': 'STRING', 'description': '定期タスクのタイトル'},
                    'recurrence': {'type': 'STRING', 'enum': ['daily', 'weekly', 'monthly'], 'description': '繰り返しの周期'},
                    'weekday': {'type': 'NUMBER', 'description': 'recurrenceがweeklyの場合の曜日（0=日曜〜6=土曜）。weekly以外では省略'},
                    'monthday': {'type': 'STRING', 'description': 'recurrenceがmonthlyの場合の日にち（1〜31の数字、または月末なら文字列"last"）。monthly以外では省略'},
                    'remind_time': {'type': 'STRING', 'description': 'リマインドしてほしい時刻（HH:MM形式）。ユーザーが時刻を言っていなければ省略する'},
                    'start_date': {'type': 'STRING', 'description': '開始日（YYYY-MM-DD形式）。ユーザーが言っていなければ省略する（省略時は今日から開始）'},
                },
                'required': ['title', 'recurrence'],
            },
        },
        {
            'name': 'update_recurring_task',
            'description': 'ユーザーが登録済みの定期タスク（「定期タスク」一覧にあるもの）の周期・曜日・日にち・リマインド時刻・タイトルの変更を依頼した場合に使う。'
                           '通常タスクの期限変更(update_task_due)やタイトル変更(update_task_title)とは別物なので、対象が定期タスク一覧にあるものなら必ずこちらを使うこと。',
            'parameters': {
                'type': 'OBJECT',
                'properties': {
                    'task_title': {'type': 'STRING', 'description': '対象の定期タスクのタイトル（「定期タスク」一覧にある通りの完全なタイトル）'},
                    'recurrence': {'type': 'STRING', 'enum': ['daily', 'weekly', 'monthly'], 'description': '変更後の周期（変えない場合は省略）'},
                    'weekday': {'type': 'NUMBER', 'description': '変更後の曜日（0=日曜〜6=土曜）。recurrenceをweeklyにする/weeklyのまま曜日だけ変える場合のみ'},
                    'monthday': {'type': 'STRING', 'description': '変更後の日にち（1〜31、または月末なら"last"）。recurrenceをmonthlyにする/monthlyのまま日にちだけ変える場合のみ'},
                    'remind_time': {'type': 'STRING', 'description': '変更後のリマインド時刻（HH:MM形式）。毎朝の通知と同じ時刻に戻したい場合は"なし"と入れる'},
                    'new_title': {'type': 'STRING', 'description': '変更後のタイトル（タイトル自体を変える場合のみ）'},
                },
                'required': ['task_title'],
            },
        },
        {
            'name': 'delete_recurring_task',
            'description': 'ユーザーが登録済みの定期タスク（「定期タスク」一覧にあるもの）の削除・停止を依頼した場合に使う。通常タスクの削除(delete_task)とは別物。',
            'parameters': {
                'type': 'OBJECT',
                'properties': {
                    'task_title': {'type': 'STRING', 'description': '削除対象の定期タスクのタイトル（「定期タスク」一覧にある通りの完全なタイトル）'},
                },
                'required': ['task_title'],
            },
        },
        {
            'name': 'record_reflection',
            'description': 'ユーザーが「タスクの時間取れませんでした」「今日は忙しかった」のように、タスクの追加やコマンドではなく、その日の状況・出来事・気持ちを報告・感想として述べた場合に使う。振り返りログとして記録する。',
            'parameters': {
                'type': 'OBJECT',
                'properties': {
                    'content': {'type': 'STRING', 'description': 'ユーザーが述べた状況・気持ちの内容（ユーザーの発言をもとに簡潔にまとめる）'},
                },
                'required': ['content'],
            },
        },
        {
            'name': 'update_material',
            'description': 'ユーザーが「〇〇の資料を直して」「資料の2番をもっと具体的にして」のように、タスクではなく登録済みの参考資料（資料一覧にあるもの）の内容修正・書き直しを明確に依頼した場合に使う。ユーザーが「資料」という言葉で言及している場合はこちらを優先すること。',
            'parameters': {
                'type': 'OBJECT',
                'properties': {
                    'material_title': {'type': 'STRING', 'description': '修正対象の資料の正式なタイトル（ユーザーが一部の言葉やキーワードだけで指定していても、「ユーザーが登録した参考資料」一覧から該当するものを選び、その一覧にある通りの完全なタイトルをここに入れること）'},
                    'instruction': {'type': 'STRING', 'description': 'ユーザーが伝えた修正内容・指示をそのまま入れる'},
                },
                'required': ['material_title', 'instruction'],
            },
        },
        {
            'name': 'look_up_business_numbers',
            'description': 'お店（屋台うなぎ・株式会社ワンバーグ）の数字についての質問に答えるために、指定した期間の実績データを調べる。'
                           '売上・費用・人件費・人件費率・食材費・原価率・FL比率・損益・利益率・客数・客単価・出数（何が売れたか）・'
                           '鰻やご飯の使用量・曜日ごとの傾向・予算の達成率などを聞かれたら、必ずこれを使うこと'
                           '（例：「人件費率は？」「先週の客単価どう？」「今月いちばん売れた日は？」「10月と11月どっちが利益出た？」「最近客数減ってる？」）。'
                           '数字についての質問をタスクとして追加してはいけない。'
                           '回答文はこちらで実データから作るので、期間だけを決めて渡せばよい。',
            'parameters': {
                'type': 'OBJECT',
                'properties': {
                    'start_date': {'type': 'STRING', 'description': '集計の開始日（YYYY-MM-DD）。'
                                   '期間の指定が無い質問は今月1日。「今日」なら今日、「昨日」なら昨日、「今週」なら今週の月曜、'
                                   '「先週」なら先週の月曜、「先月」なら先月1日、「最近」なら30日前。比較の質問（10月と11月など）は比べる期間全体の最初の日。'},
                    'end_date': {'type': 'STRING', 'description': '集計の終了日（YYYY-MM-DD）。期間の指定が無ければ今日。'
                                 '「先週」なら先週の日曜、「先月」なら先月末日。'},
                },
                'required': ['start_date', 'end_date'],
            },
        },
        {
            'name': 'reply_with_text',
            'description': '他のどのツールにも当てはまらず、ツールで何かを実行するのではなく文章で答えるだけでよい場合に使う'
                           '（相談への回答、進捗評価、要約、言い換え、確認の質問、聞き返しなど）。'
                           'ここで書いた内容がそのままユーザーへの返信になる。',
            'parameters': {
                'type': 'OBJECT',
                'properties': {
                    'message': {'type': 'STRING', 'description': 'ユーザーへの回答本文。LINEにそのまま送るので、Markdown記法は使わないこと。'},
                },
                'required': ['message'],
            },
        },
        {
            'name': 'add_task',
            'description': '他のどのツールにも明確に当てはまらない場合、つまりユーザーが新しいやること（タスク）を1件追加したいと判断した場合に使う。'
                           '判断に迷う場合のデフォルトとしてもこれを使うこと（例：「〇〇を買う」「〇〇の準備」のような、単に新しい作業を述べているだけの文）。'
                           'メッセージの中に別々のやることが複数含まれている場合はこちらではなくadd_tasksを使うこと。'
                           'ユーザーの元の文章はこちら側で自動的に解析（日付・時刻の抽出や長文の整理を含む）するので、'
                           'estimate以外のパラメータは指定しなくてよい。',
            'parameters': {
                'type': 'OBJECT',
                'properties': {'estimate': _ESTIMATE_PARAM},
                'required': [],
            },
        },
        {
            'name': 'add_tasks',
            'description': 'ユーザーの1つのメッセージの中に、互いに独立した複数のやること（タスク）が含まれている場合に使う'
                           '（例：「AをBして、それとは別にCもやっといて」のように「それとは別に」「あと」などで区切られた複数の依頼、'
                           '箇条書きで並んだ複数の作業）。単一の作業について詳しく説明しているだけの文（1件のタスク）にはadd_taskを使うこと。',
            'parameters': {
                'type': 'OBJECT',
                'properties': {
                    'items': {
                        'type': 'ARRAY',
                        'items': {
                            'type': 'OBJECT',
                            'properties': {
                                'text': {'type': 'STRING',
                                         'description': 'そのタスクにあたる元の文章の抜粋（日付・時刻の表現があればそのまま含めること）'},
                                'estimate': _ESTIMATE_PARAM,
                            },
                            'required': ['text'],
                        },
                        'description': 'タスクごとの内容',
                    },
                },
                'required': ['items'],
            },
        },
        {
            'name': 'create_calendar_event',
            'description': 'ユーザーが「カレンダーに入れて」「予定を登録して」のように、Googleカレンダーへの予定の新規登録を依頼した場合に使う。'
                           'タスク（やること）の追加とは別物で、時間が決まっている予定をカレンダーに書き込む場合のみ使うこと。'
                           '「毎週月曜」のように繰り返しの予定であれば recurrence 系のパラメータも指定すること。',
            'parameters': {
                'type': 'OBJECT',
                'properties': {
                    'title': {'type': 'STRING', 'description': '予定の名前'},
                    'date': {'type': 'STRING', 'description': 'YYYY-MM-DD形式の日付（繰り返しの場合は開始日）'},
                    'start_time': {'type': 'STRING', 'description': 'HH:MM形式の開始時刻。終日の予定なら省略する'},
                    'end_time': {'type': 'STRING', 'description': 'HH:MM形式の終了時刻。ユーザーが言っていなければ省略（開始の1時間後になる）'},
                    'recurrence': {'type': 'STRING', 'enum': ['daily', 'weekly', 'monthly'],
                                   'description': '繰り返しの周期。「毎日/毎週/毎月」と言われた場合のみ指定し、1回だけの予定なら省略する'},
                    'weekday': {'type': 'NUMBER', 'description': 'recurrenceがweeklyの場合の曜日（0=日曜〜6=土曜）'},
                    'monthday': {'type': 'STRING', 'description': 'recurrenceがmonthlyの場合の日にち（1〜31、または月末なら"last"）'},
                    'reminder_minutes': {'type': 'NUMBER', 'description': '開始の何分前に通知するか。ユーザーが具体的に言った場合のみ指定し、言っていなければ省略（Googleの標準設定のまま）'},
                },
                'required': ['title', 'date'],
            },
        },
        {
            'name': 'update_calendar_event',
            'description': 'ユーザーが「明日のバイトを17時からにして」「〇〇の通知を15分前にして」のように、Googleカレンダーにある既存の予定の時間・日付・名前・通知タイミングの変更を依頼した場合に使う。'
                           '「カレンダーの予定と空き時間」に載っている予定が対象。繰り返しの予定の場合、この操作は指定した日の1回分だけに適用される（すべての回に適用したい場合はユーザーにその旨を伝えること）。',
            'parameters': {
                'type': 'OBJECT',
                'properties': {
                    'keyword': {'type': 'STRING', 'description': '変更したい予定の名前（カレンダーに載っている通りの名前、または特定できるキーワード）'},
                    'date': {'type': 'STRING', 'description': 'YYYY-MM-DD形式。その予定が今入っている日付'},
                    'new_date': {'type': 'STRING', 'description': 'YYYY-MM-DD形式の新しい日付（日付を動かす場合のみ）'},
                    'new_start_time': {'type': 'STRING', 'description': 'HH:MM形式の新しい開始時刻（変える場合のみ）'},
                    'new_end_time': {'type': 'STRING', 'description': 'HH:MM形式の新しい終了時刻（変える場合のみ）'},
                    'new_title': {'type': 'STRING', 'description': '新しい予定の名前（変える場合のみ）'},
                    'reminder_minutes': {'type': 'NUMBER', 'description': '新しい通知タイミング（開始の何分前か）。変える場合のみ指定'},
                },
                'required': ['keyword', 'date'],
            },
        },
        {
            'name': 'delete_calendar_event',
            'description': 'ユーザーが「明日の〇〇をキャンセルして」「カレンダーから消して」のように、Googleカレンダーにある予定の削除を依頼した場合に使う。'
                           'タスクの削除（delete_task）とは別物なので、カレンダーの予定を指している場合のみ使うこと。',
            'parameters': {
                'type': 'OBJECT',
                'properties': {
                    'keyword': {'type': 'STRING', 'description': '削除したい予定の名前、または特定できるキーワード'},
                    'date': {'type': 'STRING', 'description': 'YYYY-MM-DD形式。その予定が入っている日付'},
                },
                'required': ['keyword', 'date'],
            },
        },
    ],
}]

# バッチで複数タスクへ期限を割り当てるためのツール（夜間チェックインの棚卸し返信の解釈に使用）
TOOLS_SET_DUE_BATCH = [{
    'functionDeclarations': [{
        'name': 'set_due_dates',
        'description': 'タスク一覧と、ユーザーの返信文をもとに、各タスクに割り当てる期限を返す。返信で触れられていないタスクは含めない。',
        'parameters': {
            'type': 'OBJECT',
            'properties': {
                'assignments': {
                    'type': 'ARRAY',
                    'items': {
                        'type': 'OBJECT',
                        'properties': {
                            'task_title': {'type': 'STRING', 'description': 'タスク一覧の名称と完全一致'},
                            'due': {'type': 'STRING', 'description': 'YYYY-MM-DD形式の期限'},
                            'due_time': {'type': 'STRING', 'description': 'HH:MM形式の時刻（分かる場合のみ）'},
                        },
                        'required': ['task_title', 'due'],
                    },
                },
            },
            'required': ['assignments'],
        },
    }],
}]

# バッチで複数タスクへ時刻を割り当てるためのツール（期限が近いのに時刻未設定タスクの棚卸し返信の解釈に使用）
TOOLS_SET_TIME_BATCH = [{
    'functionDeclarations': [{
        'name': 'set_times',
        'description': 'タスク一覧と、ユーザーの返信文をもとに、各タスクに割り当てる時刻を返す。返信で触れられていないタスクは含めない。',
        'parameters': {
            'type': 'OBJECT',
            'properties': {
                'assignments': {
                    'type': 'ARRAY',
                    'items': {
                        'type': 'OBJECT',
                        'properties': {
                            'task_title': {'type': 'STRING', 'description': 'タスク一覧の名称と完全一致'},
                            'due_time': {'type': 'STRING', 'description': 'HH:MM形式の時刻'},
                        },
                        'required': ['task_title', 'due_time'],
                    },
                },
            },
            'required': ['assignments'],
        },
    }],
}]
