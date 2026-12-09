# Wiring and configuration (PLCopen XML)

## Program `LadderTest` (from `ladder_test.neuron`)

Run it in a cyclic task with an interval of 10 ms.

| Signal | Direction | Address | Type |
|---|---|---|---|
| `MO1_DI_00` | input | %IX0.0 | BOOL |
| `MO1_DI_01` | input | %IX0.1 | BOOL |
| `PY_START` | input | %IX0.2 | BOOL |
| `PY_STOP` | input | %IX0.3 | BOOL |
| `MO1_DO_03` | output | %QX0.0 | BOOL |

The program holds the safe state while `neuron_fault` is TRUE. It is a design aid, not a certified safety function: a hardwired emergency stop remains the authority.

