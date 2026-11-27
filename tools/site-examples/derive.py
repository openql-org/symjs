#!/usr/bin/env python3
"""Explicitly labelled follow-up checks for the published website calculations.

These are not claimed to have appeared verbatim on a website. Each applies the
substitution/differentiation/expansion workflows from the introductory tutorial
to an actual published example, with a separately computed SymPy expectation.
"""
import json
from pathlib import Path
import signal
import sympy as s

CACHE=Path('/private/tmp/symjs-web-examples')
def deadline(*_): raise TimeoutError('derived reference deadline')
signal.signal(signal.SIGALRM,deadline)
rows=[row for row in json.loads((CACHE/'candidates.json').read_text()) if row['origin']=='published-example']
direct=list(rows)
locals_={name:getattr(s,name) for name in dir(s) if not name.startswith('_')}
for name in 'x y z t a b c n m k u v'.split():locals_[name]=s.Symbol(name)
for parent in direct:
    if parent['expected']['kind']!='scalar':continue
    try:
        signal.setitimer(signal.ITIMER_REAL,.2)
        value=s.sympify(parent['expected']['value'],locals=locals_)
        if not isinstance(value,s.Expr) or not value.free_symbols:continue
        if value.has(s.Integral,s.Sum,s.Product,s.Derivative,s.Limit):continue
        if len(str(value))>350:continue
        variable=sorted(value.free_symbols,key=str)[0]
        if not variable.name.isidentifier():continue
        v=f'new sj.Sym({json.dumps(variable.name)})'
        js='('+parent['javascript']+')'
        operations=[
            ('differentiate',lambda:s.diff(value,variable),f'sj.diff({js}, {v})'),
            ('differentiate-twice',lambda:s.diff(value,variable,2),f'sj.diff({js}, {v}, 2)'),
            ('substitute-one',lambda:value.subs(variable,1),f'{js}.subs({v}, 1)'),
            ('substitute-half',lambda:value.subs(variable,s.Rational(1,2)),f'{js}.subs({v}, sj.Rational.of(1, 2))'),
            ('substitute-affine',lambda:value.subs(variable,2*variable+1),f'{js}.subs({v}, sj.add(sj.mul(2, {v}), 1))'),
            ('expand',lambda:s.expand(value),f'sj.expand({js})'),
        ]
        for operation,calculate,code in operations:
            try:
                signal.setitimer(signal.ITIMER_REAL,.2)
                result=calculate()
                if len(str(result))>1500:continue
                rows.append({**parent,'javascript':code,'expected':{'kind':'scalar','value':str(result)},
                    'printedExpected':str(result),'origin':'derived-follow-up','followUp':operation,
                    'workflowSource':'https://docs.sympy.org/latest/tutorials/intro-tutorial/'+('calculus.html#derivatives' if operation.startswith('differentiate') else 'basic_operations.html#substitution' if operation.startswith('substitute') else 'simplification.html#expand'),
                    'python':parent['python']+'  # follow-up: '+operation})
            except Exception:pass
    except Exception:pass
    finally:signal.setitimer(signal.ITIMER_REAL,0)
(CACHE/'candidates.json').write_text(json.dumps(rows,ensure_ascii=False))
print('published',len(direct),'derived',len(rows)-len(direct))
