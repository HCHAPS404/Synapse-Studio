# MP2600iec runtime control channel: observed bytes (from our own captures)

Source: three Wireshark captures between this PC and our own MP2600iec (192.168.1.1), made while
using MotionWorks IEC. Only message structure is recorded here; no vendor code or document was
used. Everything below is an OBSERVATION; "meaning" columns are hypotheses until a client we wrote
reproduces them on the controller.

Transport: TCP to the controller, port **41100** (not 20547). One long-lived connection; the
tool also opens short HTTP connections to port 80 (ignored here). Integers little-endian.

## Frame (16-byte header + payload)

| bytes | observed |
|---|---|
| 0-1 | `01 00` version |
| 2-3 | `00 00` bind/handshake, `02 00` request, `03 00` response, `04 00` event from controller |
| 4-5 | `00 00` |
| 6-7 | payload length (u16) |
| 8-9 | service id (`0100` read/write vars, `0200`/`0300` polling, `0500`,`0600` control, `0700` file/domain) |
| 10-11 | sub-id |
| 12-15 | `00000000` (service 0700 uses `NNNN` + `ffNN`: a counter and its complement) |

## Session open (first frames on a new connection)
Type `0000` frames carry ASCII interface names (`Ade.Remoting.Services.I...Service`, e.g.
BasicSecurity, DeviceInfo, Force, DataAccess, Breakpoint, Callstack, Debug, ProConOSControl,
SimpleFileAccess). Each is answered by a 16-byte type `0100` frame holding a small id (0,1,2...).
No password or login field appeared in the capture; whether the controller can be configured to
require one is unknown.

## Runtime state commands (service `0600`)

| request (after 16-byte header) | action in MotionWorks (order matched across capture 3) |
|---|---|
| sub `0006`, payload `0100` | Cold |
| sub `0006`, payload `0200` | Warm |
| sub `0006`, payload `0300` | Hot |
| sub `0007`, no payload | Stop |
| sub `0004` / `0005` pair (service `0500` sub `0004`, then `0600` sub `0005`) | Reset (hypothesis; also seen right before a Download) |

Reply: Warm is answered by a 16-byte header echoing service and sub-id. Stop was answered by a
type `0400` event frame (`01000400 00000400 06000700 00000000 09000020`): the controller's state-
change notice, not an error.

CONFIRMED on the controller with eclr_probe.py (session open replay, no login, MotionWorks
open on a second connection): **Stop** (Run -> Stop) and **Warm** (Stop -> Run), 4 Dec 2026.
Cold and Hot were seen in MotionWorks captures but not yet sent by our own client.
Open points: how the real state (stop/run/error) is read back; the poll `0100/0003` payloads
`0840`, `0205`, `0409` need correlating with state changes.

## Download (service `0700`)
Request sequence: path string `eclr:/Domains/ProConOS/WorkSpace/Image.bin`, then a series of large
chunks (8760-byte TCP bursts, acked by 18-byte replies), then close (`...f4ff` + u32 `02`/`04`).
Not to be replayed: it replaces the program on the controller.

## Data channel (variable reads): observed, 4 Dec 2026
- MotionWorks sends one registration (service `0300`, sub `0009`, ~800 bytes) listing the watched
  variable names as ASCII, then polls (`0300`/`0008`, payload = 2-byte handle returned by the
  registration). The reply is the current values of the whole list.
- eclr_watch.py replays our captured registration and polls it read-only (works, no MotionWorks
  action needed). Switch states are visible in the reply: I-1/I-2/I-3 move 4 payload bytes each
  (offsets in eclr_watch.py), confirmed against capture 5.
- Variable WRITE message: NOT yet captured. Capture 6 (17 events) contained only physical-switch
  changes. Next: write DO_00..02 from the MotionWorks watch window with IOTest copy lines commented.

## Variable write (BOOL outputs): CONFIRMED 9 Dec 2026
Capture 8 (MotionWorks Debug dialog, "Overwrite" on MO1_DO_01) gave service `0300` sub `000c`.
eclr_write.py rebuilds the frame byte-for-byte (TRUE = `ffff`, FALSE = `0000`) and drove the pilots
O-1..O-3 (high, low, chase) from Python with no MotionWorks action. Reply: 16-byte header + `00005c17`.
Writable names are limited to MO1_DO_00..02 in the tool. Force (hold value) was not captured.
