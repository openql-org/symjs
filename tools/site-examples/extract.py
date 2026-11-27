#!/usr/bin/env python3
"""Translate freshly downloaded website examples; never reads generated corpora.

SymPy is an independent reference oracle. Unsupported Python syntax and failed
reference execution remain in the audit instead of being counted as compatibility.
"""
import ast
import contextlib
import doctest
import io
import json
from pathlib import Path
import re
import signal
import sys
import warnings
import sympy as s
from sympy.combinatorics import Permutation
from sympy.geometry.entity import GeometryEntity
from sympy.stats.rv import RandomSymbol

ROOT = Path(__file__).resolve().parents[2]
CACHE = Path('/private/tmp/symjs-web-examples')
EXPORTS = json.loads(Path('/private/tmp/symjs-web-exports.json').read_text())
ALIASES = {'Symbol': 'Sym', 'Function': 'SymFunction', 'Number': 'SymNumber',
           'Array': 'SymArray', 'Set': 'SetExpr', 'S': 'sympify', 'N': 'evalf',
           'Point2D': 'Point', 'Point3D': 'Point3D', 'Line2D': 'Line',
           'Segment2D': 'Segment', 'Ray2D': 'Ray', 'MutableDenseMatrix': 'Matrix',
           'ImmutableDenseMatrix': 'ImmutableMatrix', 'is_integer': 'isIntegerValued'}

def camel(name):
    return re.sub(r'_([a-zA-Z])', lambda m: m[1].upper(), name)

def api(name):
    name = ALIASES.get(name, camel(name))
    if name not in EXPORTS:
        raise ValueError('public export unavailable: ' + name)
    return name

def js(value):
    return json.dumps(value, ensure_ascii=False)

def encode(v):
    if v is None: return {'kind': 'none'}
    if isinstance(v, s.core.function.UndefinedFunction): return {'kind': 'function', 'value': v.__name__}
    if isinstance(v, bool): return {'kind': 'bool', 'value': v}
    if isinstance(v, float): return {'kind': 'float', 'value': v}
    if isinstance(v, s.MatrixBase): return {'kind': 'matrix', 'value': [[encode(e) for e in row] for row in v.tolist()]}
    if isinstance(v, dict): return {'kind': 'map', 'value': [[encode(k), encode(v)] for k, v in v.items()]}
    if isinstance(v, (set, frozenset)): return {'kind': 'set', 'value': [encode(x) for x in v]}
    if isinstance(v, (list, tuple, s.Tuple)): return {'kind': 'list', 'value': [encode(x) for x in v]}
    if isinstance(v, str): return {'kind': 'text', 'value': v}
    if isinstance(v, (s.Basic, int, float, complex)):
        return {'kind': 'scalar', 'value': str(v)}
    raise ValueError('unsupported reference output: ' + type(v).__name__)

def literal(v):
    if v is None: return 'null'
    if isinstance(v, bool): return str(v).lower()
    if isinstance(v, str): return js(v)
    if isinstance(v, (int, s.Integer)):
        n = int(v)
        return str(n) if abs(n) < 2**53 else f'{n}n'
    if isinstance(v, float): return repr(v)
    if isinstance(v, RandomSymbol):
        space=v.pspace
        if type(space).__name__ not in {'SingleContinuousPSpace','SingleDiscretePSpace','SingleFinitePSpace'}:
            raise ValueError('random variable requires an explicit probability-space translation: '+type(space).__name__)
        distribution=space.distribution
        if type(distribution).__name__=='FiniteDistributionHandmade':
            return 'sj.FiniteRV('+literal(v.symbol)+', '+literal(distribution.args[0])+')'
        if not type(distribution).__name__.endswith('Distribution'):
            raise ValueError('random variable requires an explicit distribution translation: '+type(distribution).__name__)
        factory=api(type(distribution).__name__.removesuffix('Distribution'))
        return 'sj.'+factory+'('+', '.join([literal(v.symbol)]+[literal(arg) for arg in distribution.args])+')'
    if isinstance(v,s.WildFunction):
        nargs=', '+array(list(v.nargs)) if isinstance(v.nargs,s.FiniteSet) else ''
        return 'new sj.WildFunction('+js(v.name)+nargs+')'
    if isinstance(v,s.Wild):
        if v.properties: raise ValueError('wildcard properties require an explicit callback translation')
        facts={camel(k):value for k,value in v._assumptions_orig.items() if isinstance(value,bool)}
        options=[js(k)+': '+js(value) for k,value in facts.items()]
        if v.exclude: options.append('exclude: '+array(v.exclude))
        return 'new sj.Wild('+js(v.name)+(', {'+', '.join(options)+'}' if options else '')+')'
    if isinstance(v,s.Dummy):
        index=int(v.dummy_index)
        if abs(index)>=2**53: raise ValueError('dummy index cannot be represented without precision loss')
        facts={camel(k):value for k,value in v._assumptions_orig.items() if isinstance(value,bool)}
        return 'new sj.Dummy('+js(v.name)+', '+js(facts)+', '+str(index)+')'
    if isinstance(v, s.Symbol):
        facts = {camel(k): value for k, value in v._assumptions_orig.items() if isinstance(value, bool)}
        return f'new sj.Sym({js(v.name)}, {js(facts)})'
    if isinstance(v, s.Float):
        sign,man,exp,_=v._mpf_
        return f'new sj.Float({{man: {(-man if sign else man)}n, exp: {exp}n}}, undefined, {{precision: {v._prec}}})'
    if isinstance(v, s.Rational): return f'sj.Rational.of({v.p}n, {v.q}n)'
    if isinstance(v, s.MatrixBase): return 'new sj.Matrix(' + array(v.tolist()) + ')'
    if isinstance(v,s.MatrixSymbol): return 'sj.MatrixSymbol('+js(v.name)+', '+literal(v.rows)+', '+literal(v.cols)+')'
    if isinstance(v,s.Identity): return 'sj.Identity('+literal(v.rows)+')'
    if isinstance(v,s.ZeroMatrix): return 'sj.ZeroMatrix('+literal(v.rows)+', '+literal(v.cols)+')'
    if isinstance(v,(s.MatAdd,s.MatMul)):
        return ('sj.add(' if isinstance(v,s.MatAdd) else 'sj.mul(')+', '.join(literal(arg) for arg in v.args)+')'
    if isinstance(v,s.MatPow): return 'sj.pow('+literal(v.base)+', '+literal(v.exp)+')'
    if isinstance(v,s.Transpose): return 'sj.Transpose('+literal(v.arg)+')'
    if isinstance(v,s.Adjoint): return 'sj.Adjoint('+literal(v.arg)+')'
    if isinstance(v,s.Trace): return 'sj.Trace('+literal(v.arg)+')'
    if isinstance(v,s.Determinant): return 'sj.det('+literal(v.arg)+')'
    if isinstance(v, Permutation): return 'new sj.Permutation(' + array(v.array_form) + ')'
    if isinstance(v, s.Quaternion):
        options = ['realField: ' + js(v.real_field)]
        if v._norm is not None: options.append('norm: ' + literal(v._norm))
        return 'sj.Quaternion(' + ', '.join(literal(x) for x in (v.a, v.b, v.c, v.d)) + ', {' + ', '.join(options) + '})'
    if isinstance(v, GeometryEntity) and type(v).__name__ in {'Point2D','Point3D','Line2D','Line3D','Segment2D','Segment3D','Ray2D','Ray3D','Circle','Ellipse','Polygon','Triangle'}:
        return 'sj.' + api(type(v).__name__) + '(' + ', '.join(literal(x) for x in v.args) + ')'
    if isinstance(v, (dict,s.Dict)): return 'new Map([' + ', '.join('['+literal(k)+', '+literal(x)+']' for k,x in v.items()) + '])'
    if isinstance(v, (tuple, list, s.Tuple)): return array(v)
    if isinstance(v, (set, frozenset)): return 'new Set(' + array(list(v)) + ')'
    if isinstance(v, s.Basic):
        if v is s.S.true: return 'true'
        if v is s.S.false: return 'false'
        if isinstance(v,(s.Add,s.Mul)):
            name='Add' if isinstance(v,s.Add) else 'Mul'
            return 'sj.'+name+'('+', '.join(literal(arg) for arg in v.args)+', {evaluate: false})'
        if isinstance(v,s.Pow): return 'sj.Pow('+literal(v.base)+', '+literal(v.exp)+', {evaluate: false})'
        if isinstance(v,s.Lambda): return 'sj.Lambda('+array(v.variables)+', '+literal(v.expr)+')'
        if isinstance(v,s.core.function.AppliedUndef): return '('+literal(v.func)+')('+', '.join(literal(arg) for arg in v.args)+')'
        if isinstance(v,s.Function):
            factory=api(v.func.__name__)
            return 'sj.'+factory+'('+', '.join(literal(arg) for arg in v.args)+')'
        if type(v).__name__.endswith('Distribution') and type(v).__name__ in EXPORTS:
            return 'new sj.'+type(v).__name__+'('+', '.join(literal(arg) for arg in v.args)+')'
        return 'sj.parse(' + js(str(v)) + ')'
    if callable(v):
        name = getattr(v, '__name__', '')
        if isinstance(v, s.core.function.UndefinedFunction):
            facts = {camel(k): value for k,value in v._kwargs.items() if isinstance(value,bool)}
            options = ['assumptions: ' + js(facts)] if facts else []
            if isinstance(v.nargs,s.FiniteSet): options.append('nargs: ' + array(list(v.nargs)))
            return 'sj.SymFunction(' + js(name) + (', {' + ', '.join(options) + '}' if options else '') + ')'
        return 'sj.' + api(name)
    raise ValueError('unsupported setup value: ' + type(v).__name__)

def array(v): return '[' + ', '.join(literal(x) for x in v) + ']'

class Translate:
    def __init__(self, ns):
        self.ns = ns
        self.bindings = {}

    def matrix(self, node):
        """Recognize raw concrete matrices without evaluating calls a second time."""
        if isinstance(node,ast.Name): return isinstance(self.ns.get(node.id),s.MatrixBase)
        if isinstance(node,ast.Attribute) and node.attr in ('T','H'): return self.matrix(node.value)
        if isinstance(node,ast.BinOp): return self.matrix(node.left) or self.matrix(node.right)
        if isinstance(node,ast.UnaryOp): return self.matrix(node.operand)
        if isinstance(node,ast.Call):
            target=self.ns.get(node.func.id) if isinstance(node.func,ast.Name) else None
            if isinstance(node.func,ast.Attribute) and isinstance(node.func.value,ast.Name):
                owner=self.ns.get(node.func.value.id)
                if isinstance(owner,type(s)): target=getattr(owner,node.func.attr,None)
            if isinstance(target,type) and issubclass(target,s.MatrixBase): return True
            if target is not None and getattr(target,'__name__','') in ('zeros','ones','eye','diag'): return True
            if isinstance(node.func,ast.Attribute) and node.func.attr in ('inv','transpose','adjoint','conjugate','subs','reshape','row','col'):
                return self.matrix(node.func.value)
        return False

    def expr(self, n):
        if isinstance(n,ast.Lambda):
            if n.args.defaults or n.args.kwonlyargs or n.args.vararg or n.args.kwarg:
                raise ValueError('lambda defaults and variadic arguments need explicit translation')
            if any(isinstance(node,ast.Compare) and any(not isinstance(op,(ast.Eq,ast.NotEq)) for op in node.ops) for node in ast.walk(n.body)):
                raise ValueError('lambda ordering requires explicit predicate translation')
            names=[arg.arg for arg in n.args.posonlyargs+n.args.args]
            namespace=self.ns; previous={name:self.bindings.get(name) for name in names}
            self.ns={**namespace,**{name:s.Symbol(name) for name in names}}
            try: body=self.expr(n.body)
            finally:
                self.ns=namespace
                for name,value in previous.items():
                    if value is None:self.bindings.pop(name,None)
                    else:self.bindings[name]=value
            return '(('+', '.join(names)+') => ('+body+'))'
        if isinstance(n, ast.Constant): return literal(n.value)
        if isinstance(n, ast.Name):
            if n.id not in self.ns: raise ValueError('unbound source name: ' + n.id)
            v = self.ns[n.id]
            if n.id == 'S' and v is s.S: return 'sj.S'
            if isinstance(v, type(s)): return 'sj'
            if callable(v): return literal(v)
            self.bindings[n.id] = literal(v)
            return n.id
        if isinstance(n, (ast.List, ast.Tuple, ast.Set)):
            values = '[' + ', '.join(self.expr(x) for x in n.elts) + ']'
            return 'new Set(' + values + ')' if isinstance(n, ast.Set) else values
        if isinstance(n, ast.Dict): return 'new Map([' + ', '.join('[' + self.expr(k) + ', ' + self.expr(v) + ']' for k,v in zip(n.keys,n.values)) + '])'
        if isinstance(n, ast.BinOp):
            left_matrix=self.matrix(n.left); right_matrix=self.matrix(n.right)
            if left_matrix and isinstance(n.op,(ast.Add,ast.Sub,ast.Mult,ast.Pow)):
                method={ast.Add:'add',ast.Sub:'sub',ast.Mult:'mul',ast.Pow:'pow'}[type(n.op)]
                return '('+self.expr(n.left)+').'+method+'('+self.expr(n.right)+')'
            if right_matrix and isinstance(n.op,ast.Mult): return '('+self.expr(n.right)+').mul('+self.expr(n.left)+')'
            if left_matrix and isinstance(n.op,ast.Div): return '('+self.expr(n.left)+').scale(sj.sympify(1).div('+self.expr(n.right)+'))'
            if isinstance(n.op, ast.Div):
                return f'sj.sympify({self.expr(n.left)}).div({self.expr(n.right)})'
            name = {ast.Add:'add', ast.Sub:'sub', ast.Mult:'mul', ast.Div:'div', ast.Pow:'pow', ast.Mod:'Mod', ast.BitAnd:'And', ast.BitOr:'Or', ast.BitXor:'Xor'}.get(type(n.op))
            if name is None: raise ValueError('unsupported binary operator')
            return f'sj.{name}({self.expr(n.left)}, {self.expr(n.right)})'
        if isinstance(n, ast.UnaryOp):
            if isinstance(n.op, ast.UAdd): return self.expr(n.operand)
            if isinstance(n.op,ast.USub) and self.matrix(n.operand): return '('+self.expr(n.operand)+').scale(-1)'
            name = 'neg' if isinstance(n.op, ast.USub) else 'Not'
            return f'sj.{name}({self.expr(n.operand)})'
        if isinstance(n, ast.Attribute):
            obj = self.expr(n.value)
            if obj == 'sj.S': return 'sj.S.' + n.attr
            if obj == 'sj': return 'sj.' + api(n.attr)
            if n.attr.startswith('is_'):
                return 'sj.' + api(n.attr) + '(' + obj + ')'
            if n.attr == 'free_symbols': return 'sj.freeSymbols(' + obj + ')'
            return '(' + obj + ').' + camel(n.attr)
        if isinstance(n, ast.Call):
            if any(k.arg is None for k in n.keywords): raise ValueError('Python kwargs unpacking')
            if any(isinstance(a, ast.Starred) for a in n.args): raise ValueError('Python argument unpacking')
            args = [self.expr(a) for a in n.args]
            if isinstance(n.func, ast.Name) and n.func.id in ('list', 'tuple', 'set'):
                if len(args) != 1: raise ValueError('container argument count')
                return 'Array.from(' + args[0] + ')'
            if isinstance(n.func, ast.Name) and n.func.id == 'S':
                return 'sj.sympify(' + ', '.join(args) + ')'
            if isinstance(n.func,ast.Name) and isinstance(self.ns.get(n.func.id),s.Lambda):
                return '('+self.expr(n.func)+').call('+', '.join(args)+')'
            if isinstance(n.func, ast.Attribute) and n.func.attr.startswith('is_') and not (isinstance(n.func.value,ast.Name) and isinstance(self.ns.get(n.func.value.id),type(s))):
                fn = '(' + self.expr(n.func.value) + ').' + camel(n.func.attr)
            else:
                fn = self.expr(n.func)
            if fn == 'sj.Rational': fn = 'sj.Rational.of'
            if isinstance(n.func, ast.Attribute) and n.func.attr == 'rewrite' and n.args:
                target = self.ns.get(n.args[0].id) if isinstance(n.args[0],ast.Name) else None
                if callable(target): args[0] = js(camel(getattr(target,'__name__','')))
            if n.keywords:
                args.append('{' + ', '.join(camel(k.arg) + ': ' + self.expr(k.value) for k in n.keywords) + '}')
            prefix = 'new ' if fn.startswith('sj.') and EXPORTS.get(fn[3:],{}).get('isClass') else ''
            return prefix + fn + '(' + ', '.join(args) + ')'
        if isinstance(n, ast.Subscript):
            if isinstance(n.slice, ast.Slice): raise ValueError('Python slice')
            obj = self.expr(n.value)
            if isinstance(n.slice, ast.Tuple): return '('+obj+').get('+', '.join(self.expr(e) for e in n.slice.elts)+')'
            return '(' + obj + ')[' + self.expr(n.slice) + ']'
        if isinstance(n, ast.Compare) and len(n.ops) == 1:
            op = n.ops[0]; a=self.expr(n.left); b=self.expr(n.comparators[0])
            if isinstance(op, (ast.Eq,ast.NotEq)):
                return ('!' if isinstance(op,ast.NotEq) else '') + f'same({a}, {b})'
            name={ast.Lt:'Lt',ast.LtE:'Le',ast.Gt:'Gt',ast.GtE:'Ge'}.get(type(op))
            if name: return f'sj.{name}({a}, {b})'
        raise ValueError('unsupported Python syntax: ' + type(n).__name__)

class Deadline(Exception): pass
def alarm(*_): raise Deadline('reference deadline (1 second)')

def extract():
    signal.signal(signal.SIGALRM, alarm)
    pages=json.loads((CACHE/'pages.json').read_text())
    extra='--extra' in sys.argv
    only=sys.argv[sys.argv.index('--source')+1] if '--source' in sys.argv else None
    updating=extra or only is not None
    candidates=json.loads((CACHE/'candidates.json').read_text()) if updating else []
    previous=json.loads((ROOT/'examples/extraction-gaps.json').read_text()) if updating else {}
    if only:
        candidates=[row for row in candidates if only not in row['source']]
        previous['gaps']=[row for row in previous.get('gaps',[]) if only not in row['source']]
    gaps=previous.get('gaps',[]); seen=set(); counters=previous.get('countsBySource',{})
    defaults={name:getattr(s,name) for name in dir(s) if not name.startswith('_')}
    defaults.update(zip('x y z t a b c n m k u v'.split(),s.symbols('x y z t a b c n m k u v')))
    defaults['sympy'] = s
    for page in pages:
        if only and only not in page['url']:continue
        if extra and page['id']<54:continue
        ns=dict(defaults); count=0
        for bi,block in enumerate(page['blocks']):
            text=block['text']
            try:
                if '>>>' in text:
                    examples=doctest.DocTestParser().get_examples(text)
                elif page['id']==0 or page['id']>=54:
                    examples=[doctest.Example(ast.get_source_segment(text,node),'') for node in ast.parse(text).body]
                else: continue
            except (ValueError,SyntaxError): continue
            for ei,example in enumerate(examples):
                src=example.source.strip()
                location={'source':page['url']+('#'+block['anchor'] if block['anchor'] else ''), 'block':bi,'example':ei,'python':src}
                try:
                    tree=ast.parse(src)
                    if any(isinstance(n,(ast.Import,ast.ImportFrom)) and not ((getattr(n,'module','') or '').startswith('sympy') or isinstance(n,ast.Import) and all(a.name=='sympy' for a in n.names)) for n in ast.walk(tree)):
                        raise ValueError('non-SymPy import')
                    if not all(isinstance(n,(ast.Expr,ast.Assign,ast.AnnAssign,ast.Import,ast.ImportFrom)) for n in tree.body):
                        raise ValueError('Python control flow or definition')
                    if any(isinstance(n,ast.Attribute) and n.attr.startswith('_') for n in ast.walk(tree)):
                        raise ValueError('private Python attribute')
                    is_expr=len(tree.body)==1 and isinstance(tree.body[0],ast.Expr)
                    if is_expr and isinstance(tree.body[0].value,ast.Call) and isinstance(tree.body[0].value.func,ast.Name) and tree.body[0].value.func.id in ('print','display') and len(tree.body[0].value.args)==1:
                        tree.body[0].value=tree.body[0].value.args[0]
                    translated=None
                    if is_expr:
                        tr=Translate(ns)
                        translated=tr.expr(tree.body[0].value)
                    if any(isinstance(n,ast.Constant) and isinstance(n.value,int) and abs(n.value)>10**30 for n in ast.walk(tree)):
                        raise ValueError('large reference input retained for separate verification')
                    signal.setitimer(signal.ITIMER_REAL,0.4)
                    with warnings.catch_warnings(), contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                        warnings.simplefilter('ignore')
                        if is_expr:
                            value=eval(compile(ast.Expression(tree.body[0].value),'<website-example>','eval'),ns)
                        else:
                            exec(compile(tree,'<website-setup>','exec'),ns)
                            continue
                    if value is None: continue
                    expected=encode(value)
                    setup='\n'.join('const '+name+' = '+code+';' for name,code in tr.bindings.items())
                    key=(setup,translated,json.dumps(expected,sort_keys=True))
                    if key in seen: continue
                    seen.add(key)
                    candidates.append({**location,'setup':setup,'javascript':translated,'expected':expected,'printedExpected':str(value),'origin':'published-example'})
                    count+=1
                except Exception as error:
                    if src and not src.startswith(('from ','import ')):
                        gaps.append({**location,'stage':'translation-or-reference','reason':str(error)[:240]})
                finally: signal.setitimer(signal.ITIMER_REAL,0)
        counters[page['url']]=count
        (CACHE/'candidates.json').write_text(json.dumps(candidates,ensure_ascii=False))
        (ROOT/'examples/extraction-gaps.json').write_text(json.dumps({'countsBySource':counters,'gaps':gaps},ensure_ascii=False,indent=2)+'\n')
        print(page['id'],count,flush=True)
    (CACHE/'candidates.json').write_text(json.dumps(candidates,ensure_ascii=False))
    (ROOT/'examples/extraction-gaps.json').write_text(json.dumps({'countsBySource':counters,'gaps':gaps},ensure_ascii=False,indent=2)+'\n')
    print('candidates',len(candidates),'gaps',len(gaps))

if __name__=='__main__': extract()
