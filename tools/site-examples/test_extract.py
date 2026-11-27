"""Execute translated website conventions against independent SymPy results."""
import ast
import json
from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[2]
subprocess.run(['node', str(ROOT/'tools/site-examples/exports.mjs')], cwd=ROOT, check=True)
from extract import Translate, encode
import sympy as s
from sympy.combinatorics import Permutation
from sympy.stats import Normal, Die, E


class WebsiteTranslationTests(unittest.TestCase):
    def test_matrix_operators_and_typed_setup_values(self):
        x,y,w,z=s.symbols('x y w z')
        namespace={'Matrix':s.Matrix,'I':s.I,'x':x,'y':y,
                   'P':s.Matrix([[1,1],[0,1]]),'D':s.diag(2,3),
                   'q':s.Quaternion(1,2,3,4),
                   'q_set':s.Quaternion(w,x,y,z,norm=1),
                   'q_complex':s.Quaternion(s.I,2,3,4,real_field=False),
                   'p':Permutation(0,1,2),'a':s.Point(0,0),'b':s.Point(3,4),
                   'f':s.Function('f',real=True,nargs=1)}
        namespace.update({'a_wild':s.Wild('a'),'a_excluded':s.Wild('a',exclude=[x]),
                          'd1':s.Dummy('u'),'d2':s.Dummy('u'),'r':s.Float(s.pi,80),
                          'L':s.Lambda(x,x**2),'X':Normal('X',0,1),'Ddie':Die('D',6),'E':E,
                          'V':Normal('X',0,1)**2,'Dummy':s.Dummy,'Wild':s.Wild,'S':s.S,'Rational':s.Rational})
        A=s.MatrixSymbol('A',2,2)
        namespace.update({'A':A,'A2':A**2,'AT':A.T,'trace':s.trace,'Z':s.ZeroMatrix(2,3),'Id':s.Identity(2)})
        sources=['Matrix([[1,x],[y,1]])**2','P*D*P**-1','2*P','P/2','-P',
                 'q.norm()','q_set.norm()','q_complex.real_field','p.order()',
                 'a.distance(b)','f(x).is_real','P == P.copy()',
                 '(I,1) == (I,1)','f(x,y)']
        sources+=['x.match(a_wild)','x.match(a_excluded)','(x + 1).match(a_wild + 1)',
                  'd1 == d2','d1 == d1','d1.dummy_eq(d2)','(d1 + d2).atoms(Dummy)',
                  'r.evalf(60)','L(3)','E(X)','E(X**2)','E(V)','E(Ddie)',
                  'Matrix(2,2,lambda i,j: i+j)',
                  'S(2).match(Wild("b",properties=[lambda k: k.is_integer]))',
                  'Rational(1,2).match(Wild("b",properties=[lambda k: k.is_integer]))']
        sources+=['A.rows','A2.rows','AT.cols','Z.cols','Id.rows','trace(A)','(A**-1).rows']
        rows=[]
        for source in sources:
            translator=Translate(namespace)
            javascript=translator.expr(ast.parse(source,mode='eval').body)
            setup='\n'.join(f'const {name} = {code};' for name,code in translator.bindings.items())
            try: expected=encode(eval(source,namespace))
            except TypeError: expected={'kind':'expected-error','name':'TypeError'}
            rows.append({'source':source,'javascript':javascript,'setup':setup,'expected':expected})
        code="""
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as sj from './packages/symjs/dist/index.js';
import { agrees, same } from './tools/site-examples/support/check.mjs';
const rows=JSON.parse(fs.readFileSync(0,'utf8'));
for (const row of rows) {
  try {
    const value = new vm.Script(`(() => { ${row.setup}; return ${row.javascript}; })()`).runInNewContext({sj,same,Map,Set},{timeout:1000});
    assert.notEqual(row.expected.kind,'expected-error',row.source);
    assert.ok(agrees(value,row.expected),row.source + ' => ' + String(value));
  } catch(error) {
    if (row.expected.kind !== 'expected-error' || error.name !== row.expected.name) throw error;
  }
}
console.log(rows.length+' independent reference checks passed');
"""
        run=subprocess.run(['node','--input-type=module','-e',code],cwd=ROOT,
                           input=json.dumps(rows),text=True,capture_output=True)
        self.assertEqual(run.returncode,0,run.stdout+'\n'+run.stderr)
        self.assertIn(str(len(rows))+' independent reference checks passed',run.stdout)


if __name__=='__main__': unittest.main()
