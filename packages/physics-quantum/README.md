# @symjs/physics-quantum

Extend module of [symjs](https://github.com/openql-org/symjs) for quantum physics, to be ported from SymPy's `sympy.physics.quantum`. It requires the base module `@symjs/symjs` (peer dependency).

This package is not published to npm yet; it is used from the symjs repository
(a bun or pnpm workspace).

```ts
import { Matrix } from '@symjs/symjs';
import { gates } from '@symjs/physics-quantum';

gates.H().mul(gates.H()).equals(Matrix.eye(2)); // true
```

It holds provisional gate matrices (`gates`) and a few expression types (`Commutator`, `Tr`, `Wavefunction`, `Wigner3j`) until `sympy.physics.quantum` is ported.

## License

MIT. This package contains code ported from SymPy (`sympy.physics.quantum`, `sympy.physics.secondquant` and `sympy.physics.wigner`), which is also subject to SymPy's BSD 3-Clause license; see [LICENSE](LICENSE) for the notice. Not affiliated with or endorsed by the SymPy developers.
