(* Reference test program for the Modbus RUN/STOP contract (Structured Text, IEC 61131-3).

   Written from scratch for this project. NOT compiled or downloaded by Synapse Studio: load it
   with the controller's own programming tool, once, during a lab session.

   Contract used by the Edge Daemon (services/edge-daemon/.../targets/modbus_plc.py):
     command register  (holding): 1 = RUN, 0 = STOP
     status register   (holding): 1 = running, 0 = stopped
   The E-STOP input is read here too, so the PLC refuses RUN on its own while it is not ok.

   TO CONFIRM IN THE LAB before use:
     - the %MW address that Modbus holding register 1 and 0 map to (see the Modbus server
       configuration of the project; the mapping is not yet confirmed);
     - the physical input for estop_ok (the E-STOP wiring on the USB-4750 DIO module).
*)
PROGRAM CellRunProbe
VAR
  cmd_run    AT %MW1 : INT := 0;     (* written by the daemon over Modbus: 1 = RUN, 0 = STOP *)
  status_run AT %MW0 : INT := 0;     (* read by the daemon over Modbus: 1 = running *)
  estop_ok   AT %IX0.0 : BOOL;       (* TRUE when the E-STOP circuit is released *)
  running    : BOOL := FALSE;
END_VAR

IF cmd_run = 1 AND estop_ok THEN
  running := TRUE;
ELSIF cmd_run = 0 OR NOT estop_ok THEN
  running := FALSE;
END_IF;

IF running THEN
  status_run := 1;
ELSE
  status_run := 0;
END_IF;
END_PROGRAM
