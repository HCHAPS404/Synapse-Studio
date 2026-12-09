(* Lab scenario: chase over four pilots, started and stopped from Python.

   Written from scratch for this project. Load it with MotionWorks IEC once (variables grid and
   body pasted separately, as for CellRunProbe), assign the program to FastTsk, Make, Download.

   Global variable to create first (Global_Variables > User Variables):
     PY_RUN : BOOL   usage VAR_GLOBAL, no address.   Python writes it with eclr_write.py.

   VARIABLES GRID of the program (usage VAR_EXTERNAL = no address, same names as the globals):
     PY_RUN, MO1_DO_00, MO1_DO_01, MO1_DO_02, MO1_DO_03 : BOOL   VAR_EXTERNAL
   and local, usage VAR:
     tmr : TON        idx : INT := 0

   BODY: *)

tmr(IN := PY_RUN AND NOT tmr.Q, PT := T#400ms);

IF NOT PY_RUN THEN
  idx := 0;
ELSIF tmr.Q THEN
  idx := idx + 1;
  IF idx > 3 THEN
    idx := 0;
  END_IF;
END_IF;

MO1_DO_00 := PY_RUN AND (idx = 0);
MO1_DO_01 := PY_RUN AND (idx = 1);
MO1_DO_02 := PY_RUN AND (idx = 2);
MO1_DO_03 := PY_RUN AND (idx = 3);
