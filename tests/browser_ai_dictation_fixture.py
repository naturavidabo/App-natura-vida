"""Exercise the microphone button in Chromium using a mocked speech platform (no real microphone)."""
from pathlib import Path
import os

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as playwright:
    binary = os.environ.get('NV_CHROMIUM') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None)
    browser = playwright.chromium.launch(executable_path=binary, args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 393, 'height': 852}, is_mobile=True, has_touch=True)
    page.set_content('<form><textarea id="i">Pepe</textarea><button id="mic">🎙</button><span id="s"></span><button id="send">Enviar</button></form>')
    page.evaluate("""() => {
      window.sent=0;window.edits=0;window.starts=0;
      document.querySelector('form').onsubmit=e=>{e.preventDefault();window.sent++;};
      document.querySelector('textarea').oninput=()=>window.edits++;
      window.SpeechRecognition=class {
        start(){window.starts++;window.rec=this;this.onstart();}
        stop(){this.onend();}
        abort(){window.aborted=true;}
      };
    }""")
    page.add_script_tag(path=root/'js/ai-dictation.js')
    page.evaluate("""() => {window.removeMic=window.NVAIDictation.mount({button:document.querySelector('#mic'),input:document.querySelector('#i'),status:document.querySelector('#s')});}""")
    def approve(dialog):
        assert 'enviar tu voz' in dialog.message
        dialog.accept()
    page.once('dialog', approve)
    page.get_by_role('button', name='Dictar consulta').tap()
    assert page.evaluate('window.starts') == 1
    assert page.evaluate('window.rec.lang') == 'es-BO'
    page.evaluate("""() => window.rec.onresult({resultIndex:0,results:[Object.assign([{transcript:'irrelevante'}],{isFinal:false})]})""")
    assert page.locator('textarea').input_value() == 'Pepe'
    page.evaluate("""() => window.rec.onresult({resultIndex:0,results:[Object.assign([{transcript:'ventas de hoy'}],{isFinal:true})]})""")
    assert page.locator('textarea').input_value() == 'Pepe ventas de hoy'
    page.get_by_role('button', name='Detener dictado').tap()
    assert 'Revisa el texto' in page.get_by_role('status').inner_text()
    assert page.evaluate('[window.edits,window.sent]') == [1,0]
    page.locator('textarea').fill('Stock del aceite')
    assert page.locator('textarea').input_value() == 'Stock del aceite'
    page.evaluate('window.removeMic()')
    browser.close()

print('Chromium móvil: consentimiento, botones, texto editable y sin envío automático.')
