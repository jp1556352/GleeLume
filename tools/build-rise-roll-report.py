from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / 'GleeLume-Rise-and-Roll-Issue-Report.docx'
BLUE = '164B62'
issues = [
 ('RR-1', 'Major', 'Open', 'Volatile sessions and no resume', 'server/src/rise-roll.mjs; server/src/server.mjs; docs/RISE-AND-ROLL-ISSUES.md', 'Start a game and restart the Node server, or leave the session inactive for 15 minutes.', 'Rise & Roll sessions are isolated in memory and expire after 15 minutes. No resident data is saved. The current server does not restore these sessions. Durable storage needs a reviewed schema and retention plan.', 'Service tests verify independent sessions and expiry. Restart/resume is documented as not implemented.'),
 ('RR-2', 'Major', 'Open', 'Phone motion was not physically verified', 'rise-roll/controller.js; rise-roll/controller.html', 'Open the shared-phone controller on a physical iPhone or Android device, grant motion permission where required, and gently shake.', 'Motion detection uses acceleration change with a cooldown; iPhone permission is requested from a user gesture. The communal screen has a large accessible roll button when sensors are unavailable.', 'Chromium test dispatched simulated motion events. No physical Android or iPhone was available; sensor behavior, permission prompt and gentleness remain unverified.'),
 ('RR-3', 'Moderate', 'Open', 'Bonus and power-up mechanics need approval', 'rise-roll/index.html; server/src/rise-roll.mjs; docs/RISE-AND-ROLL-PROPOSALS.md', 'Attempt to enable the proposed enhancements in the setup screen.', 'Both options remain unavailable and the server forces both off. Separate challenge and power-up proposals are in the review document; no unapproved effects are implemented.', 'Setup UI shows classic play and disabled options. Service test confirms submitted enhancement values cannot activate them.'),
 ('RR-4', 'Moderate', 'Open', 'Trademark clearance pending', 'rise-roll/index.html; docs/RISE-AND-ROLL-ISSUES.md', 'Review the game name and branding before a commercial release.', 'Added a visible release reminder. Clearance itself remains outstanding.', 'Trademark reminder is present in the rules screen.'),
 ('RR-5', 'Moderate', 'Resolved', 'Communal screen could not resume after refresh', 'rise-roll/host.js; rise-roll/controller.js; server/src/rise-roll.mjs; server/src/server.mjs', 'Reload the communal browser while a Rise & Roll game is active.', 'The host stores its private token in session storage and securely reattaches while the in-memory server session is live. The phone reconnects with its persistent browser controller identifier. Restart recovery remains a separate open issue.', 'Service and WebSocket resume tests plus Chromium E2E refresh check. Server restart recovery is not implemented.'),
 ('RR-6', 'Moderate', 'Open', 'Cross-browser and screen reader coverage is incomplete', 'rise-roll/index.html; rise-roll/controller.html; rise-roll/style.css; rise-roll/host.js', 'Use the game with screen readers, keyboard-only operation, and TV browsers at different resolutions.', 'Large text, keyboard focus styles, visible text indicators, responsive layout, live result status and reduced motion preference are included. Broader assistive-technology and 720p/1080p device checks remain outstanding.', 'Automated Chromium checks and axe scans passed for setup and game screen; a 390×844 phone viewport was exercised. No physical TV or screen reader test was performed.'),
 ('RR-7', 'Major', 'Resolved', 'Single-phone pairing and action validation', 'server/src/rise-roll.mjs; server/src/server.mjs', 'Pair two distinct phone identifiers with the same QR token, send a roll outside the game, or repeat a roll immediately.', 'A random expiring pairing token binds one stable phone identifier. Other identifiers are rejected. The server checks pairing, game state, duplicate timing, die roll, movement and turn advancement.', 'WebSocket integration verifies the host, phone, second-phone rejection, start and server-returned roll update. Service tests verify invalid turn, duplicate action, expiry and isolation.'),
 ('RR-8', 'Minor', 'Resolved', 'Board endpoints could obstruct an exact finish', 'server/src/rise-roll.mjs; server/test/rise-roll.test.mjs', 'Generate a board where a snake or ladder starts on the square before the finish in exact-roll mode.', 'The penultimate square is reserved and cannot be any jump endpoint. Every board has disjoint endpoints and leaves both start and finish clear.', 'Generator tests cover board sizes 25, 50, 75 and 100 and assert endpoint uniqueness, direction and safe penultimate square.'),
 ('RR-9', 'Minor', 'Resolved', 'Arrow glyphs rendered as missing symbols', 'rise-roll/host.js; rise-roll/style.css', 'View ladder and snake markers in Chromium with the bundled font.', 'Replaced arrow glyphs with explicit text labels, preserving direction by wording and color.', 'Browser screenshot review after the change confirmed readable ladder and snake markers.'),
 ('RR-10', 'Moderate', 'Resolved', 'Existing browser regression script skipped async waits', 'tools/e2e.mjs', 'Run the full existing GleeLume E2E suite through its seeded proven-answer section.', 'The test harness called asynchronous game creation and start methods without awaiting them. It now waits for both operations before inspecting seeded state.', 'Existing GleeLume E2E passed 169/169 checks, including 31 axe scans with no WCAG A/AA violations. Chromium was used in this environment.'),
]

doc = Document()
sec = doc.sections[0]
sec.top_margin = Inches(.55); sec.bottom_margin = Inches(.55); sec.left_margin = Inches(.8); sec.right_margin = Inches(.8)
styles = doc.styles
styles['Normal'].font.name = 'Arial'; styles['Normal']._element.rPr.rFonts.set(qn('w:ascii'), 'Arial'); styles['Normal']._element.rPr.rFonts.set(qn('w:hAnsi'), 'Arial'); styles['Normal'].font.size = Pt(9.5); styles['Normal'].font.color.rgb = RGBColor(28, 40, 48)
for sname,size in [('Title',27),('Heading 1',17),('Heading 2',13)]:
    style=styles[sname];style.font.name='Arial';style._element.rPr.rFonts.set(qn('w:ascii'),'Arial');style._element.rPr.rFonts.set(qn('w:hAnsi'),'Arial');style.font.size=Pt(size);style.font.bold=True;style.font.color.rgb=RGBColor(0,0,0)
    style.paragraph_format.space_before=Pt(8);style.paragraph_format.space_after=Pt(3)
title_ppr=styles['Title']._element.get_or_add_pPr()
title_borders=title_ppr.find(qn('w:pBdr'))
if title_borders is not None:title_ppr.remove(title_borders)

p=doc.add_paragraph(style='Title');p.add_run('Rise and Roll Issue Report')
p=doc.add_paragraph();p.paragraph_format.space_after=Pt(12);r=p.add_run('GleeLume implementation review · 31 December 2026');r.font.size=Pt(11);r.font.color.rgb=RGBColor(75,91,99)
doc.add_heading('Summary',level=1)
doc.add_paragraph('The Rise & Roll feature is implemented as an integrated GleeLume board game with a server-authoritative dice and turn flow, setup choices, original themed board styling and one shared phone controller. Automated server and browser checks passed. Physical motion behavior, durable game resumption, commercial trademark clearance and final enhancement rules remain open.')
summary=doc.add_table(rows=1,cols=3);summary.alignment=WD_TABLE_ALIGNMENT.CENTER;summary.style='Table Grid'
for cell,text in zip(summary.rows[0].cells,['Severity','Open','Resolved']):cell.text=text
for c in summary.rows[0].cells:
    shade=OxmlElement('w:shd');shade.set(qn('w:fill'),BLUE);c._tc.get_or_add_tcPr().append(shade)
    for run in c.paragraphs[0].runs:run.font.bold=True;run.font.color.rgb=RGBColor(255,255,255)
for sev in ['Major','Moderate','Minor']:
    row=summary.add_row().cells;row[0].text=sev;row[1].text=str(sum(1 for x in issues if x[1]==sev and x[2]=='Open'));row[2].text=str(sum(1 for x in issues if x[1]==sev and x[2]=='Resolved'))
doc.add_paragraph('')
doc.add_heading('Verification results',level=1)
for line in [
 'Node server suites: 63 passed, 0 failed. This includes the existing Clue & Seek unit and WebSocket suites plus nine Rise & Roll service and protocol tests.',
 'Rise & Roll browser run: passed setup, 25-square themed board, one-phone pairing, simulated motion roll, standings and axe scans on setup and board screens.',
 'Pages assembly: passed; Rise & Roll pages and assets are included in the static output.',
 'Existing full GleeLume E2E suite: 169/169 checks passed with Chromium, 31 axe scans and 0 WCAG A/AA violations.',
 'Physical Android and iPhone tests: not performed. Simulated browser motion is not evidence of sensor behavior on a device.',
]:
    p=doc.add_paragraph(style='List Bullet');p.add_run(line)
doc.add_heading('Issue register',level=1)
for code,severity,status,title,files,repro,resolution,verification in issues:
    issue_heading=doc.add_heading(f'{code}  {title}',level=2);issue_heading.paragraph_format.keep_with_next=True
    p=doc.add_paragraph();p.paragraph_format.space_after=Pt(3)
    p.paragraph_format.keep_with_next=True
    r=p.add_run(f'{severity} severity · {status}');r.bold=True;r.font.color.rgb=RGBColor(22,75,98)
    fields=[('Affected files',files),('Steps to reproduce',repro),('Resolution',resolution),('Verification',verification)]
    for i,(label,value) in enumerate(fields):
        p=doc.add_paragraph();p.paragraph_format.space_after=Pt(3)
        p.paragraph_format.keep_with_next=i<len(fields)-1
        lead=p.add_run(label+': ');lead.bold=True;p.add_run(value)
footer=sec.footer.paragraphs[0];footer.alignment=WD_ALIGN_PARAGRAPH.RIGHT
run=footer.add_run('GleeLume · Rise & Roll');run.font.size=Pt(9);run.font.color.rgb=RGBColor(80,95,103)
doc.save(OUT)
print(OUT)
