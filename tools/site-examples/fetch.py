#!/usr/bin/env python3
"""Download public documentation discovered during the web-example audit.

This deliberately reads live HTML, not the repository's doctest/unit-test corpora.
Cached HTML stays outside the repository; sources.json records hashes and URLs.
"""
import concurrent.futures
import hashlib
import json
from pathlib import Path
import sys
import urllib.request
from bs4 import BeautifulSoup

CACHE = Path('/private/tmp/symjs-web-examples')
ROOT = Path(__file__).resolve().parents[2]
PATHS = '''
tutorials/intro-tutorial/intro.html
tutorials/intro-tutorial/gotchas.html
tutorials/intro-tutorial/basic_operations.html
tutorials/intro-tutorial/simplification.html
tutorials/intro-tutorial/calculus.html
tutorials/intro-tutorial/solvers.html
tutorials/intro-tutorial/matrices.html
tutorials/intro-tutorial/manipulation.html
guides/assumptions.html
guides/solving/solve-equation-algebraically.html
guides/solving/solve-system-of-equations-algebraically.html
guides/solving/solve-ode.html
guides/solving/solve-matrix-equation.html
modules/core.html
modules/evalf.html
modules/simplify/simplify.html
modules/functions/elementary.html
modules/functions/combinatorial.html
modules/functions/special.html
modules/integrals/integrals.html
modules/integrals/transforms.html
modules/series/series.html
modules/series/sequences.html
modules/series/fourier.html
modules/solvers/solvers.html
modules/solvers/solveset.html
modules/solvers/ode.html
modules/solvers/inequalities.html
modules/solvers/diophantine.html
modules/matrices/matrices.html
modules/matrices/expressions.html
modules/ntheory.html
modules/polys/basics.html
modules/polys/reference.html
modules/logic.html
modules/sets.html
modules/geometry/index.html
modules/geometry/points.html
modules/geometry/lines.html
modules/geometry/ellipses.html
modules/geometry/polygons.html
modules/combinatorics/permutations.html
modules/combinatorics/perm_groups.html
modules/combinatorics/named_groups.html
modules/combinatorics/subsets.html
modules/combinatorics/partitions.html
modules/discrete.html
modules/algebras.html
modules/tensor/array.html
modules/vector/index.html
modules/vector/fields.html
modules/stats.html
modules/printing.html
'''.split()
URLS = ['https://gochikika.ntt.com/Features/SymPy.html'] + [
    'https://docs.sympy.org/latest/' + p for p in PATHS]
URLS += [
    'https://home.hirosaki-u.ac.jp/relativity/コンピュータ演習/sympy-演習/微分・積分/',
    'https://j-parc.jp/ctrl/documents/articles/HHGP/Lectures2021/第12回%20Python入門講座：数式処理%28sympy%29.slides.html',
    'https://math1a.compute.dtu.dk/SymPy/demo1_matricesdeterminants.html',
    'https://robertsj.github.io/ne415_notes/lectures/L13_SymbolicComputationWithSymPy.html',
]

def fetch(item):
    index, url = item
    path = CACHE / f'{index:03}.html'
    try:
        if not path.exists():
            from urllib.parse import quote
            request = urllib.request.Request(quote(url, safe=':/%#?=&'), headers={'User-Agent': 'symjs-documentation-example-audit/1.0'})
            with urllib.request.urlopen(request, timeout=45) as response:
                path.write_bytes(response.read())
        data = path.read_bytes()
        soup = BeautifulSoup(data, 'html.parser')
        main = soup.select_one('article.bd-article') or soup.select_one('main') or soup
        blocks = []
        for pre in main.select('pre'):
            section = pre.find_parent('section')
            blocks.append({'text': pre.get_text(), 'anchor': section.get('id', '') if section else ''})
        return {'id': index, 'url': url, 'title': soup.title.get_text() if soup.title else url,
                'sha256': hashlib.sha256(data).hexdigest(), 'blocks': blocks, 'error': None}
    except Exception as error:
        return {'id': index, 'url': url, 'error': str(error), 'blocks': []}

if __name__ == '__main__':
    CACHE.mkdir(parents=True, exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        rows = list(pool.map(fetch, enumerate(URLS)))
    (CACHE / 'pages.json').write_text(json.dumps(rows, ensure_ascii=False))
    summary = [{**{k: v for k, v in row.items() if k != 'blocks'},
                'codeBlocks': len(row['blocks'])} for row in rows]
    (ROOT / 'examples').mkdir(exist_ok=True)
    (ROOT / 'examples/sources.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'pages': len(rows), 'blocks': sum(len(r['blocks']) for r in rows),
                      'errors': [r for r in summary if r['error']]}, ensure_ascii=False))
