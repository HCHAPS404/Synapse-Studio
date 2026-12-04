# 10 · Diagnostics

Every diagnostic has: a code, a severity, the exact source span, a one-line message
in plain English (Spanish translation available), an explanation, and when possible
a suggested fix that tools can apply. `neuron explain NE0201` prints the long form.

```
error[NE0201]: cannot add a length to a duration
  --> motion.neuron:14:19
   |
14 |   let t = travel + 250 ms
   |           ------   ^^^^^^ duration (time)
   |           |
   |           length (mm)
   = help: did you mean `travel / speed + 250 ms`?
```

`NE` codes are errors, `NL` codes are lints (warnings, configurable).

## 10.1 Families

| Range | Area |
|---|---|
| NE00xx | lexical and syntax |
| NE01xx | names, modules, patterns |
| NE02xx | types, units, numeric |
| NE03xx | effects, resources, ownership, recursion |
| NE04xx | time, deadlines, loops, scheduling |
| NE05xx | dialects |
| NE06xx | hardware, targets, memory |
| NE07xx | cells, links, clock domains |
| NE08xx | safety and electrical |
| NE09xx | verification |
| NE10xx | translation between languages (emitters, importers, state-table kernels) |
| NE11xx | services: Core API and Edge Daemon (never emitted by the compiler) |
| NE12xx | Synapse Engine and digital twin (never emitted by the compiler) |
| NE13xx | AI assistant (never emitted by the compiler) |

## 10.2 Initial catalogue

| Code | Message |
|---|---|
| NE0001 | tab character used for indentation |
| NE0002 | dedent does not match any enclosing indentation level |
| NE0003 | unexpected token |
| NE0004 | unterminated string or block comment |
| NE0005 | expected an indented block after `:` |
| NE0006 | invalid numeric literal (for example a number glued to its unit: `5ms`) |
| NE0007 | invalid escape sequence |
| NE0008 | invalid character or byte literal (non-ASCII or empty) |
| NE0009 | unexpected indentation at top level |
| NE0010 | unknown dialect in module header |
| NE0011 | unclosed bracket |
| NE0012 | contract (`requires`, `ensures`, `invariant`) outside the start of a function body |
| NE0013 | content after the `cell` block in a cell file |
| NE0014 | a number and its unit are not separated by exactly one space |
| NE0015 | non-ASCII character in a name |
| NE0016 | invalid `{...}` interpolation in a string |
| NE0101 | unknown name |
| NE0102 | name already defined in this scope |
| NE0103 | non-exhaustive `match` |
| NE0104 | circular import |
| NE0105 | private item used outside its module |
| NE0106 | import breaks the standard-library layering |
| NE0107 | `neuron.lock` is stale or its content hash does not match |
| NE0108 | invalid `neuron.toml` |
| NE0201 | incompatible dimensions |
| NE0202 | unit expected / unit not allowed here |
| NE0203 | invalid operation on an affine unit |
| NE0204 | lossy `as` conversion; use the suggested method |
| NE0205 | literal out of range for its type |
| NE0206 | unknown unit |
| NE0207 | arithmetic overflow proven at compile time |
| NE0208 | type mismatch |
| NE0209 | wrong, missing, repeated or surplus arguments in a call |
| NE0210 | assignment to something that is not mutable |
| NE0211 | class does not implement an interface method, or a value does not satisfy an interface |
| NE0212 | no such field, method or variant |
| NE0214 | `break`, `continue` or `return` outside the construct that allows it |
| NE0215 | `mut` marker missing or unexpected at a call site |
| NE0216 | constant index out of bounds |
| NE0217 | function does not return on every path |
| NE0301 | activity accesses a resource it declared it does not use |
| NE0302 | recursion not allowed in this dialect |
| NE0303 | `mut` argument aliases another argument or a global |
| NE0304 | `var` shared across cores; use a channel or signal |
| NE0305 | reference escapes its call |
| NE0306 | signal written by more than one activity |
| NE0401 | period is not a multiple of the base tick |
| NE0402 | task can miss its deadline |
| NE0403 | loop without a static bound in a real-time dialect |
| NE0404 | blocking operation in a task or interrupt |
| NE0405 | hard deadline requested on a soft real-time target |
| NE0406 | deadline longer than the period |
| NE0407 | duration or integer attribute is not a constant |
| NE0501 | construct not allowed in this dialect |
| NE0502 | combinational loop in `hdl` |
| NE0601 | hardware resource bound twice |
| NE0602 | register field access violates its access rights |
| NE0603 | pin does not support this function |
| NE0604 | memory budget exceeded |
| NE0605 | requested clock frequency not achievable |
| NE0606 | derived rate error above tolerance |
| NE0607 | unknown target, chip, board or device manifest |
| NE0608 | peripheral option beyond what the chip supports |
| NE0610 | construct not supported by the selected code generator |
| NE0701 | link latency budget cannot be met |
| NE0702 | clock domain crossing without synchronizer |
| NE0703 | tag mapped to incompatible types or units on two devices |
| NE0704 | module or sequence placed on a device that cannot run it |
| NE0705 | module or sequence fits no device of the cell |
| NE0801 | incompatible voltage levels without isolation or level shifting |
| NE0802 | output without a safe state |
| NE0803 | `on fault` drives an output |
| NE0804 | robot target outside workspace or joint limits |
| NE0805 | mutex zone entered without lock |
| NE0901 | verification property violated (counterexample attached) |
| NE0902 | state unreachable |
| NE0903 | deadlock: state or step without outgoing transition |
| NE0904 | state machine without exactly one `initial` state |
| NE1001 | source text of another language cannot be parsed |
| NE1002 | construct of the source language has no Neuron equivalent |
| NE1003 | translation is less faithful than the project policy allows |
| NE1004 | state table beyond the limits of the micro-kernel |
| NE1101 | service: compile job rejected (size or limit) |
| NE1102 | service: compile job timed out or killed |
| NE1103 | service: rate limit |
| NE1104 | service: guest quota or sandbox expired |
| NE1105 | service: authentication failed |
| NE1106 | service: permission denied |
| NE1107 | service: version conflict |
| NE1108 | service: package signature invalid |
| NE1109 | service: command not allowed |
| NE1110 | service: deployment blocked |
| NE1111 | service: device offline or not paired |
| NE1112 | service: timing profile invalid |
| NE1201 | engine: invalid configuration |
| NE1202 | engine: signal type changed |
| NE1203 | engine: rewind target outside the history |
| NE1204 | engine: device cannot be snapshotted |
| NE1205 | engine: invalid scene file |
| NE1301 | ai: assistant not configured |
| NE1302 | ai: request to the provider failed |
| NE1303 | ai: proposal did not pass `neuron check` within the attempt budget |

## 10.3 Initial lints

| Code | Message |
|---|---|
| NL0001 | naming style |
| NL0201 | unchecked float division in device code |
| NL0202 | default numeric type used on a target without FPU |
| NL0203 | software floating point cost |
| NL0301 | bare number carries a physical quantity in a public signature |
| NL0402 | WCET analysis unavailable for this target |
| NL0403 | interrupt without `@min_interval`; left out of the response-time analysis |
| NL0501 | large value copy |
| NL0601 | interrupt nesting not supported; priorities flattened |
| NL0901 | verification inconclusive (inputs only, limits reached, or coarse time) |
