"""Run: CHROMIUM=/path/to/chromium python tests/browser_smoke.py
Requires the Python playwright package and Chromium. Uses a local temporary server.
"""
import functools
import json
import os
import shutil
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

def run():
    handler=functools.partial(QuietHandler, directory=str(ROOT/'app'))
    server=ThreadingHTTPServer(('127.0.0.1',0),handler)
    thread=threading.Thread(target=server.serve_forever,daemon=True); thread.start()
    try:
        with sync_playwright() as pw:
            chromium=os.getenv('CHROMIUM') or shutil.which('chromium') or shutil.which('google-chrome')
            browser=pw.chromium.launch(executable_path=chromium)
            for kind,width in [('wedding',1280),('party',390)]:
                page=browser.new_page(viewport={'width':width,'height':845},accept_downloads=True)
                errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
                page.goto('http://127.0.0.1:'+str(server.server_port))
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                page.locator('#watch-top').click()
                page.wait_for_function('document.querySelector("video").currentTime > 0.1')
                assert abs(page.locator('video').evaluate('v=>v.duration')-15)<.2
                page.keyboard.press('Escape')
                assert page.locator('#player').is_hidden()
                page.locator('[data-format="'+kind+'"]').click()
                page.locator('[name=lead]').fill('Ίρις')
                if kind=='wedding':
                    page.locator('[name=second]').fill('Θεόδωρος')
                else:
                    assert page.locator('#second-field').is_hidden()
                page.locator('[name=language]').select_option('el')
                page.locator('[name=venue]').fill('Λάρνακα')
                page.locator('#event button[type=submit]').click()
                page.locator('[name=origin]').fill('Στο σινεμά')
                page.locator('[name=detail]').fill('Ένα εισιτήριο')
                page.locator('[name=ending]').fill('Ανοίγουν οι πόρτες')
                page.locator('[name=offlimits]').fill('Ιδιωτικό θέμα')
                page.locator('#photo').set_input_files(str(ROOT/'app/assets/cinema-poster.jpg'))
                page.wait_for_function('document.querySelector("#photo-preview").naturalWidth > 0')
                page.locator('#save').click()
                page.reload()
                assert page.locator('[name=lead]').input_value()=='Ίρις'
                page.locator('#event button[type=submit]').click()
                assert page.locator('#photo-wrap').is_hidden()
                page.locator('#story button[type=submit]').click()
                assert page.locator('#download').is_disabled()
                page.locator('#approved').check()
                with page.expect_download() as dl:
                    page.locator('#download').click()
                brief=json.loads(dl.value.path().read_text())
                assert brief['status']=='locally_approved_storyboard'
                assert brief['assets']==[] and len(brief['scenes'])==3
                assert brief['durationSeconds']==(75 if kind=='wedding' else 60)
                assert brief['cast']==(['Ίρις','Θεόδωρος'] if kind=='wedding' else ['Ίρις'])
                page.evaluate('window.print = () => {window.printCalled = true}')
                page.locator('#cue').click()
                assert page.evaluate('window.printCalled')
                cue=page.locator('#print-sheet').text_content()
                assert 'Οδηγίες προβολής' in cue and 'Ιδιωτικό θέμα' not in cue and '€' not in cue
                page.locator('#back-story').click()
                page.locator('[name=ending]').fill('Νέα σκηνή')
                page.locator('#story button[type=submit]').click()
                assert page.locator('#download').is_disabled()
                page.locator('#erase').click()
                page.reload()
                assert page.locator('[name=lead]').input_value()==''
                assert not errors,errors
                page.close()
                print('Passed',kind,width,'px: playback, draft, ephemeral photo, approval, Greek export, print hook, revision, erase.')
            browser.close()
    finally:
        server.shutdown();server.server_close()
if __name__=='__main__':
    run()
