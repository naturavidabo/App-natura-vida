from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
js=(ROOT/'js/ai-assistant.js').read_text(encoding='utf-8')
assert 'directorOperationalResponseV830' in js
assert 'data-ai-mode-v830="operate"' in js
assert 'Núcleo operativo verificable' in js
print('Director IA OK')

assert 'REQUEST_WATCHDOG_MS=22000' in js
assert 'resetPendingV831' in js
assert "response=deterministic;" in js
assert "await answerWithEngine(q); response=mergeDirectorWithExternalV830" not in js
