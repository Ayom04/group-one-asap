# CAD

The source parts of the robot's body. The ROS model uses copies of these, scaled from millimetres,
in `ros2_ws/src/delivery_bot/delivery_bot_description/meshes/`.

| Folder | What | Used in the ROS model as |
|---|---|---|
| [`v2/`](v2/) | **Current robot.** Square, 200 × 200 mm | `version:=v2` (the default) |
| [`v2/v3_base/`](v2/v3_base/) | From the other group (their v3): base tray `BIN-01`, motor mounts `BIN-02`–`BIN-05`, castor mount `BIN-06`, and `parts_list.csv` (holes and fasteners). In one assembly frame, mm | 2WD: `BIN-01`, `BIN-02` (front left), `BIN-03` (front right), `BIN-06` (castor). `BIN-04`/`BIN-05` are for 4WD and not used |
| [`v2/nithub/`](v2/nithub/) | Our decks: `nithub2_stl.STL` (200 × 200, sits on the tray) and `nithub1_stl.STL` (193 × 193, on top of nithub2). Exported standing on edge, each at its own origin, mm | `nithub2.stl`, `nithub1.stl` |
| [`v1/`](v1/) | **First robot.** Round SR500, 240 mm across: plates, skins, cargo tray, lid, lidar ring, castor riser and shim | `version:=v1` |

How v2's parts are stacked and placed, and which positions are assumptions, is in
`ros2_ws/src/delivery_bot/README.md` under "The model → v2".
