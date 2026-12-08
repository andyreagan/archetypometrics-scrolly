"""Generate site/turn.html from site/index.html: same page, but the three primary dimensions are
introduced as one 3D cloud seen from a corner, then flattened and turned, instead of swapping axes.

usage: python3 scripts/make_turn.py
"""
from pathlib import Path

site = Path(__file__).resolve().parent.parent / "site"
s = (site / "index.html").read_text()

start = s.index('    <section class="step" data-scene="dims12">')
end = s.index('    <section class="step" data-scene="dims45">')
steps = '''    <section class="step" data-scene="view3" data-view="iso">
      <h2>The essential dimensions of character space</h2>
      <p>Singular value decomposition does the same thing for all 464 traits at once, giving what the paper calls the essential dimensions. Its output is used as is: the data are not centered, and the dimensions are not rotated.</p>
      <p>Here are the first three together, seen from a corner: <b>Fool ⇔ Hero</b>, <b>Angel ⇔ Demon</b>, and <b>Traditionalist ⇔ Adventurer</b>. Dots are now coloured by each character&rsquo;s leading archetype; nearer dots are larger and darker.</p>
      <div id="scree"></div>
      <p>Percentage of variance explained by each essential dimension. These three primary dimensions account for 59.4%, and three secondary ones for another 15.1%. A few higher dimensions are complex traits, but they are otherwise noise.</p>
    </section>

    <section class="step" data-scene="view3" data-view="12">
      <h2>Fool ⇔ Hero, Angel ⇔ Demon</h2>
      <p>Flatten the cloud onto its first two dimensions. The first revolves around persistence, resourcefulness, competence, and intelligence, or the lack of them. The second is aligned with being helpful or harmful to others, having or not having virtue and honor, and being giving or taking. It is named in part after the trait angelic ⇔ demonic.</p>
      <p>Heroes, Villains, and Fools had been proposed before as distinct social types. Here they are three cardinal directions of one plane, with Angels as the fourth.</p>
    </section>

    <section class="step" data-scene="view3" data-view="13">
      <h2>Traditionalist ⇔ Adventurer</h2>
      <p>A quarter turn about the Fool ⇔ Hero axis stands the third dimension up: serious, predictable, humorless, and uncreative at the bottom; playful, unpredictable, funny, and creative at the top.</p>
      <p>Michael Scott and Ted Lasso rise together. On the previous plane they were far apart.</p>
    </section>

    <section class="step" data-scene="view3" data-view="23">
      <h2>Danger against structure</h2>
      <p>Another quarter turn, this time about the vertical, points Fool ⇔ Hero straight at you and out of sight. What is left is Angel ⇔ Demon across and Traditionalist ⇔ Adventurer up: saints and martinets below, playful angels and chaos agents above.</p>
      <p>The three primary dimensions are congruent with the three dimensions of essential meaning found for words: weak ⇔ powerful, safe ⇔ dangerous, and structured ⇔ unstructured.</p>
    </section>

'''
s = s[:start] + steps + s[end:]
for a, b in [
    ("<title>Archetypometrics, scrolled</title>", "<title>Archetypometrics, scrolled (with 3D turns)</title>"),
    ('<p class="kicker">Archetypometrics, scrolled</p>', '<p class="kicker">Archetypometrics, scrolled, with 3D turns</p>'),
    ("Dimensions four and five. Across:", "Dimensions four and five, where the dots regroup rather than turn. Across:"),
]:
    assert a in s, a
    s = s.replace(a, b)
(site / "turn.html").write_text(s)
print("wrote", site / "turn.html")
