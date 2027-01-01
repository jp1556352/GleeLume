"""Write the Walkabout issue register and the latest automated check results."""
from datetime import datetime, timezone
import json
from pathlib import Path
import sys
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.enum.text import WD_ALIGN_PARAGRAPH

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "GleeLume-Walkabout-Issue-Report.docx"
if "--ci-failure" in sys.argv:
    evidence = {"date": datetime.now(timezone.utc).date().isoformat(), "checks": [
        {"title": "Pages estate checks", "pass": False, "detail": "Review the failed Walkabout step in the Pages workflow."}]}
else:
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "tools/artifacts/walkabout-checks.json"
    evidence = json.loads(source.read_text(encoding="utf-8-sig"))

doc = Document()
doc.core_properties.title = "GleeLume Walkabout issue report"
doc.core_properties.author = "GleeLume"
section = doc.sections[0]
section.page_width, section.page_height = Inches(8.5), Inches(11)
section.left_margin = section.right_margin = section.top_margin = section.bottom_margin = Inches(1)
for style, size in [("Normal", 12), ("Title", 18), ("Heading 1", 15), ("Footer", 11)]:
    s = doc.styles[style]
    s.font.name, s.font.size, s.font.color.rgb = "Times New Roman", Pt(size), RGBColor(0,0,0)
    font = s.element.get_or_add_rPr().rFonts
    for attr in list(font.attrib):
        if "theme" in attr.lower():
            del font.attrib[attr]
    for border in s.element.xpath("./w:pPr/w:pBdr/w:bottom"):
        border.set(qn("w:val"), "nil")
    s.paragraph_format.line_spacing = 1.1
    s.paragraph_format.space_before = Pt(12 if style == "Heading 1" else 0)
    s.paragraph_format.space_after = Pt(6)
    if style in ("Title","Heading 1"):
        s.font.bold = True
        s.paragraph_format.keep_with_next = True

def item(label, body):
    p = doc.add_paragraph()
    p.paragraph_format.keep_together = True
    p.add_run(label+"  ").bold = True
    p.add_run(body)

def table(rows):
    t = doc.add_table(rows=0, cols=3)
    t.autofit = False
    widths = [2.20, .95, 3.35]
    for column, width in zip(t.columns, widths):
        column.width = Inches(width)
    borders = OxmlElement("w:tblBorders")
    for side in ("top","bottom","left","right","insideH","insideV"):
        line = OxmlElement("w:"+side)
        for key,value in {"val":"single","sz":"5","color":"D9D9D9"}.items():
            line.set(qn("w:"+key),value)
        borders.append(line)
    t._tbl.tblPr.append(borders)
    for i, values in enumerate(rows):
        row = t.add_row()
        props = row._tr.get_or_add_trPr()
        props.append(OxmlElement("w:cantSplit"))
        if not i:
            props.append(OxmlElement("w:tblHeader"))
        for cell, width, value in zip(row.cells, widths, values):
            cell.width = Inches(width)
            p = cell.paragraphs[0]
            p.paragraph_format.keep_with_next = not i
            p.paragraph_format.space_before = p.paragraph_format.space_after = Pt(3)
            p.add_run(value).bold = not i
            if not i:
                shade = OxmlElement("w:shd")
                shade.set(qn("w:fill"),"E1E9EF")
                cell._tc.get_or_add_tcPr().append(shade)

footer = section.footer.paragraphs[0]
footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
number = OxmlElement("w:fldSimple")
number.set(qn("w:instr"),"PAGE")
footer._p.append(number)
doc.add_paragraph("GleeLume Walkabout issue report", "Title")
checks = evidence["checks"]
failed = [check for check in checks if not check["pass"]]
summary = f"{len(failed)} of {len(checks)} checks failed. Hold release until the failures are resolved." if failed else (
    "All listed checks passed. The remaining release checks cover physical devices, comfort and the hosted site.")
doc.add_paragraph(datetime.fromisoformat(evidence["date"]).strftime("%d %B %Y") + ". " + summary)
if failed:
    doc.add_heading("Open test failures", 1)
    for check in failed:
        item(check["title"]+" (high).",check["detail"]+" The cause is unconfirmed. Reproduce the failure, correct it and rerun the suite.")
doc.add_heading("Automated checks", 1)
table([("Coverage","Result","Evidence")] + [(c["title"],"Passed" if c["pass"] else "Failed",c.get("detail") or "Completed without errors.") for c in checks])
doc.add_heading("Resolved access and reliability issues", 1)
item("High. Losing the host’s pause.",
     "Choosing a different destination on the phone cleared the pause flag. The server now keeps the host’s choice. A regression test reproduced the fault, then confirmed that steps count only after the host resumes.")
item("High. Failed saves in Clue & Seek.",
     "On Windows a brief file lock could interrupt an atomic save while phones joined. The store now retries the rename for up to 310 ms. The store and WebSocket tests cover temporary locks, rollback and simultaneous pairing.")
item("High. Access to the estate.",
     "The former map needed a server and led into games. The 3D walk opens independently. Browser checks visited every attraction without leaving Walkabout and returned to the library with WebGL disabled.")
item("Medium. Reconnecting a phone.",
     "Reloading the controller could lose the pairing. It now keeps the token in tab storage when available and clears the URL fragment. The browser test reloaded the phone and sent steps through the existing server.")
doc.add_heading("Resolved scenery and navigation issues", 1)
item("High. Obstructed paths.",
     "Two benches and a railing narrowed the woodland and waterside routes. The benches moved back and the rail was shortened. Collision checks sample the centre and edges of the two-metre walking corridor and cross the bridge in both directions.")
item("High. Hall entrance and upper gallery.",
     "Stonework crossed the threshold and a plant below the gallery blocked movement above it. Splitting the stonework and clearing the obstruction restored access. Tests cover all ground-floor rooms, the guarded stairs, both wings and direct travel to the gallery.")
item("Medium. Unstable scenery.",
     "The wildlife geometry had an incomplete coordinate triple, which produced an invalid bounding sphere. The buffer now contains complete points. The pavilion also has a single roof to prevent overlapping surfaces. Browser checks and visual inspection covered both changes.")
item("Medium. Missing game coverage.",
     "The hub and estate used different spellings for Rise & Roll. The check now normalises hub paths before comparing them with unique game IDs. It rejects missing models, missing images and links that would launch a game.")
item("Medium. Fullscreen rendering cost.",
     "The resolution limit used the initial window size. Switching to a larger display could exceed the preset’s pixel budget. The renderer now recalculates the limit on resize. An ultrawide browser check confirmed the medium preset stayed within 1.75 million pixels.")
doc.add_heading("Resolved library and test issues", 1)
item("Medium. Library contrast.",
     "The coral badge gave white text too little contrast. A darker background passed the automated contrast check. The browser suite checks the hub alongside the existing multiplayer screens.")
item("Medium. Opening Walkabout from a typed address.",
     "Without the trailing slash, the Node server returned a page with broken relative paths. It now redirects to the directory and keeps query parameters. The HTTP test checks the redirect, the entry page, a script and a texture.")
item("Low. Missing icons and unreliable test timing.",
     "Some pages requested the icon at the domain root. They now use a relative path. Updated browser checks find the current game card and wait for navigation and seat updates before acting. The static project path was checked across three browser engines.")
doc.add_heading("Open checks and recommended action", 1)
item("High priority. Physical access and comfort.",
     "Test the intended computer, television, tablets and phones with care staff. Check readability at viewing distance, touch targets, sound, motion permission, QR scanning and step detection. Keep phone steps optional while these checks are open.")
item("Medium priority. Long sessions and publication.",
     "The development PC averaged 58.9 to 59.9 frames per second in heavy rain. A separate simulation with a slower CPU averaged 54.9, with one frame taking 200 ms. Measure sustained motion and memory on lower-powered hardware. After owner approval, verify the hosted paths and phone connection.")
doc.save(OUTPUT)
print("Wrote",OUTPUT.name)
