# Delivery Bot (ROS 2 Jazzy)

A differential-drive delivery robot with a 360° lidar, modelled in URDF/xacro from the team's CAD
parts and simulated in Gazebo Harmonic, with SLAM mapping (slam_toolbox) and navigation (Nav2).

There are two versions of the body. Both drive, map and navigate the same way:

| Version | Body | Where |
|---|---|---|
| **v2** (default) | Square, 200 × 200 mm. The other group's v3 base tray, motor mounts and castor mount (2WD, JGB37-520 motors, castor at the back), then the nithub2 and nithub1 decks on top | `urdf/v2/`, `meshes/v2/` |
| **v1** | Round SR500, 240 mm across, two decks with a cargo compartment under a lid | `urdf/v1/`, `meshes/v1/` |

Every launch file takes `version:=v1` or `version:=v2` (default `v2`). The CAD source files of
both are in [`cad/`](../../../cad/) at the repo root.

## Packages

| Package | What it holds |
|---|---|
| `delivery_bot_description` | The robot model (xacro) for v1 and v2, STL meshes, and an RViz-only launch with joint sliders |
| `delivery_bot_bringup` | Gazebo launch, worlds (`empty.sdf`, `room.sdf`), ROS–Gazebo bridge config, RViz configs, SLAM (slam_toolbox) and navigation (Nav2) launches and configs, saved maps |

```
delivery_bot/
├── delivery_bot_description/
│   ├── urdf/
│   │   ├── delivery_bot.urdf.xacro     top file: picks urdf/<version>/ with the version argument
│   │   ├── v2/delivery_bot_v2.xacro    v2 body, wheels, castor, lidar (all in one file)
│   │   ├── v1/delivery_bot_v1.xacro    v1: includes v1/base, v1/wheels, v1/sensors
│   │   ├── delivery_bot.gazebo.xacro   both: wheel friction, diff-drive, joint states, lidar sensor
│   │   ├── inertia.xacro               box / cylinder / sphere inertia macros
│   │   └── materials.xacro
│   ├── meshes/v2/                      6 STL parts (millimetres)
│   ├── meshes/v1/                      10 STL parts (millimetres)
│   ├── launch/display.launch.py
│   └── rviz/delivery_bot.rviz
└── delivery_bot_bringup/
    ├── launch/sim.launch.py            Gazebo + robot + bridge
    ├── launch/slam.launch.py           sim + slam_toolbox, to build a map
    ├── launch/navigation.launch.py     sim + Nav2 on a saved map: click a goal, it drives there
    ├── config/bridge.yaml  config/slam_toolbox.yaml
    ├── config/nav2_params_v2.yaml  config/nav2_params_v1.yaml
    ├── rviz/sim.rviz  rviz/slam.rviz
    ├── worlds/                         empty.sdf, room.sdf
    └── maps/                           room.yaml + room.pgm (saved map of room.sdf)
```

## Build

```bash
cd ~/ros2_ws
colcon build --packages-select delivery_bot_description delivery_bot_bringup
source install/setup.bash
```

## Run

View the model in RViz, with sliders for the wheel joints:

```bash
ros2 launch delivery_bot_description display.launch.py               # v2
ros2 launch delivery_bot_description display.launch.py version:=v1    # v1
```

Simulate in Gazebo (with RViz):

```bash
ros2 launch delivery_bot_bringup sim.launch.py                    # empty world
ros2 launch delivery_bot_bringup sim.launch.py world:=room.sdf    # room with walls
```

Options: `version:=v1`, `gui:=false` (no Gazebo window), `rviz:=false`, and `x`, `y`, `z`, `yaw`
for the spawn pose.

Drive it from a second terminal:

```bash
source ~/ros2_ws/install/setup.bash
ros2 run teleop_twist_keyboard teleop_twist_keyboard
```

## Make a map (SLAM)

`slam.launch.py` starts the simulation (the `room.sdf` world by default), slam_toolbox in online
async mapping mode, and RViz with the map in view:

```bash
ros2 launch delivery_bot_bringup slam.launch.py                  # room.sdf
ros2 launch delivery_bot_bringup slam.launch.py world:=empty.sdf
```

Drive around from a second terminal until the map in RViz is complete. The map only grows while
the robot moves: slam_toolbox takes a new scan every 20 cm or 17° of travel, and marks a cell only
when two scans agree, so before the robot moves the map is just a small patch around it. Go slowly
and pass every wall and obstacle at least once:

```bash
ros2 run teleop_twist_keyboard teleop_twist_keyboard
```

Then save the map from a third terminal, without stopping the launch:

```bash
cd ~/ros2_ws/src/delivery_bot/delivery_bot_bringup/maps
ros2 run nav2_map_server map_saver_cli -f room --ros-args -p use_sim_time:=true -p save_map_timeout:=10.0
```

`save_map_timeout` gives it 10 s to find `/map`. The default is 2 s, and on some networks ROS takes
longer than that to connect, which fails with `Failed to spin map subscription`.

This writes `room.yaml` (resolution, origin) and `room.pgm` (the image). Rebuild so the map is copied
into `install/`, where the navigation launch will look for it.

A map of `room.sdf` is already saved in `maps/`: 5 cm per cell, 10.1 × 10.1 m. The room's inside
is 10 × 10 m, and both boxes are in place. It was made with v1; the room is the same for v2, so the
same map works for both.

The settings are in `config/slam_toolbox.yaml`, which starts from slam_toolbox's defaults. Lines
changed for this robot are marked `# bot`: the 12 m lidar range, and a scan every 20 cm or 17° of
travel, because the robot is small and slow.

The map→odom→base_footprint transforms come from slam_toolbox (`map → odom`) and the diff-drive
plugin (`odom → base_footprint`). In RViz the fixed frame is `map`.

## Navigate (Nav2)

`navigation.launch.py` starts the simulation, Nav2 with the saved map, and RViz with Nav2's tools:

```bash
ros2 launch delivery_bot_bringup navigation.launch.py
```

Wait about 15 s, until RViz shows the map and the robot. Then:

1. Click **Nav2 Goal** in RViz's top toolbar. Click it again before every goal: it switches off
   after each one.
2. Click on the map where the robot should go, a few metres away, and drag to set which way it
   should face. A goal within 25 cm of the robot counts as reached, so it only turns on the spot.

The robot plans a path around the walls and boxes (green line), and drives there. Click a new goal
at any time to change its mind.

- **Where it thinks it is:** AMCL matches the lidar to the map. It starts at the spawn pose
  (0, 0, facing +X), so no "2D Pose Estimate" is needed. If you move the robot by hand in Gazebo, or
  spawn it elsewhere, use **2D Pose Estimate** in RViz to show it where it is.
- **Map and world go together:** the default is `room.sdf` with `maps/room.yaml`. For another world,
  make its map first (above), then run
  `ros2 launch delivery_bot_bringup navigation.launch.py world:=<world>.sdf map:=<full path to its .yaml>`.
- Options: `version:=v1`, `gui:=false`, `rviz:=false`, `params_file:=...`.

The settings are in `config/nav2_params_<version>.yaml`, which start from Nav2's defaults (MPPI
controller, NavFn planner, collision monitor). Lines changed for this robot are marked `# bot`:

| Setting | Value | Why |
|---|---|---|
| Base frame | `base_footprint` | The robot's root frame |
| Footprint (v2) | Rectangle, 3 cm ahead of the axle to 17 cm behind it, ±13 cm sideways; MPPI checks the footprint | v2 turns about its front axle, so its outline is not a circle around `base_link` |
| Robot radius (v1) | 0.13 m | The v1 body is 0.24 m across |
| Inflation | 0.35 m | Keeps paths away from walls |
| Top speed | 0.3 m/s, 1.5 rad/s | Within the Gazebo diff-drive plugin's limits |
| Acceleration | 0.5 m/s², 1.5 rad/s² | The diff-drive plugin's limits |
| AMCL lidar range | 0.12–12 m | The lidar's range |
| AMCL start pose | (0, 0, 0) | The spawn pose |
| Collision monitor | 0.5 s transform tolerance, 2 s scan timeout | In simulation, scans can arrive a little ahead of the latest odom transform. The defaults (0.2 s, 1 s) made it stop the robot again and again |
| MPPI samples | 1000 | Half the default, to leave CPU for Gazebo |

### Topics

| Topic | Type | Direction |
|---|---|---|
| `/cmd_vel` | `geometry_msgs/Twist` | ROS → Gazebo |
| `/odom` | `nav_msgs/Odometry` | Gazebo → ROS |
| `/tf` | `tf2_msgs/TFMessage` (`odom → base_footprint`) | Gazebo → ROS |
| `/joint_states` | `sensor_msgs/JointState` | Gazebo → ROS |
| `/scan` | `sensor_msgs/LaserScan` (360 samples, 0.12–12 m, 10 Hz) | Gazebo → ROS |
| `/clock` | `rosgraph_msgs/Clock` | Gazebo → ROS |
| `/map` | `nav_msgs/OccupancyGrid` | slam_toolbox while mapping; map_server while navigating |
| `/goal_pose` | `geometry_msgs/PoseStamped` | RViz's Nav2 Goal → Nav2 |
| `/plan` | `nav_msgs/Path` | Nav2's planned path |

## The model

Frames follow REP 103 (X forward, Y left, Z up). Both versions name the drive wheels, their joints
and the lidar the same way, so the Gazebo setup, SLAM and Nav2 work with either.

### v2 (square)

```
base_footprint
└── base_link                 (middle of the drive axle, at the tray floor's underside, 66.5 mm up)
    ├── left_wheel_link / right_wheel_link      continuous joints
    ├── castor_wheel_link     (ball castor at the back)
    └── lidar_link            (scan origin, on top of nithub1)
```

The printed parts and motors are all visuals of `base_link`. Bottom to top, in the v3 assembly
frame (mm, X forward from the tray's centre):

| Height (Z) | Part | Source |
|---|---|---|
| −50.5 | floor | wheels: 65 mm on the motor shaft at Z = −18 |
| −38.5 to 16 | castor mount, under the back of the tray | `BIN-06_CasterMount` |
| −32 to 16 | motor mounts, under the front corners | `BIN-02_MotorMount_FL`, `BIN-03_MotorMount_FR` |
| 16 to 78 | base tray (open top, 2 mm floor) | `BIN-01_Base` |
| 78 to 113 | nithub2: 200 × 200 deck with a raised boss and a 66 mm hole | `nithub 2_stl.STL` |
| 113 to 140 | nithub1: 193 × 193 deck (top at 120) with corner posts (to 140) | `nithub1_stl.STL` |
| 120 to 160 | lidar (scan plane at 150, above the posts) | generic |

How it was put together:

- The v3 parts were exported in one assembly frame (X forward, Y left), so they keep their
  positions and are only scaled from millimetres.
- The **wheel axle** comes from the motor mounts. Their gearbox face has the JGB37-520's six M3
  holes on a 31 mm circle (motor centre at X = 67.8, Z = −11) and a 12 mm hole 7 mm below it: the
  motor's offset output shaft, at Z = −18.
- **`base_link` is at the middle of that axle**, not the tray's centre. A two-wheel robot turns
  about its axle, and the diff-drive plugin's `/odom` describes that point, so `base_link` has to be
  there. The tray's centre is 67.8 mm behind it.
- The **nithub parts** were exported standing on edge (their CAD Y is the thickness). They are
  turned flat, with their CAD Z facing forward.

Assumptions, as properties at the top of `urdf/v2/delivery_bot_v2.xacro`:

| Item | Value | Why |
|---|---|---|
| Wheels | 65 mm, 26.4 mm wide, centred 115 mm out (0.23 m apart) | `Components/Wheel 65mm.step`; gearbox face at 97–100 mm plus the hub |
| Ball castor | 12 mm tall | Fills the gap from the castor mount (Z = −38.5) to the floor, so the robot sits level |
| nithub stack | nithub2 on the tray's rim, nithub1 straight on nithub2's boss (no standoffs) | From the team: tray → nithub2 → nithub1 |
| nithub facing | CAD Z = forward | Not in the CAD. If it is the other way round, change `nithub_rpy` |
| Lidar | Cylinder, 70 mm across, 40 mm tall, centred on the body | Which lidar is not decided yet |
| Motors | JGB37-520 as 36 mm cylinders, 55 mm long | `Components/JGB37-520.step` |
| Mass | 1.5 kg body + wheels, castor, lidar | Estimate: printed parts, motors, battery, Pi, driver |

Collision: one box for the body (tray floor to nithub1), spheres for the wheels and the castor
ball, a cylinder for the lidar.

### v1 (round)

```
base_footprint
└── base_link                (underside of the lower plate, 51 mm above the floor)
    ├── left_wheel_link / right_wheel_link      continuous joints
    ├── front_castor_wheel_link / rear_castor_wheel_link
    ├── battery_link, skin_lower_link, upper_deck_link,
    │   skin_upper_link, cargo_tray_link, lid_link
    └── lidar_ring_link
        └── lidar_link       (scan origin)
```

Stack heights above `base_link`, taken from the part thicknesses:

| Height | Part |
|---|---|
| 0.000 m | lower plate (4 mm) |
| 0.004 m | lower skin (83 mm), battery case |
| 0.087 m | upper deck (4 mm) |
| 0.091 m | upper skin (121 mm) and cargo tray: the cargo compartment |
| 0.212 m | lid (5 mm) |
| 0.217 m | lidar ring (6.5 mm), then the lidar |

- The STLs are in millimetres, and each part was exported at its own origin, so the xacro files
  stack them using the heights above.
- The CAD front (the side with the sensor openings in the upper skin) is its −Y, so every mesh is
  turned 90° about Z to face ROS +X.
- The upper skin was exported with its centre at (121.98, 126.39) mm. Its visual origin moves it back
  to the robot's centre.

The v1 assembly has no wheels, motors or lidar, so these are simple shapes sized to fit:

| Item | Value | Why |
|---|---|---|
| Drive wheels | 65 mm diameter, 26 mm wide | Fit the lower plate's 75 × 37 mm cut-outs |
| Wheel separation | 0.19 m | The cut-outs are centred 95 mm from the middle |
| Ride height | 51 mm to the underside of the plate | Castor riser 39 mm + shim 2 mm + ball castor ~10 mm |
| Castors | Front and rear, 85 mm from the centre | Mounting holes in the lower plate |
| Lidar | Cylinder, 70 mm diameter, 40 mm tall | Sits on the printed lidar ring |
| Masses | ~2.2 kg in total, estimated per part | Printed parts plus battery |

### Keeping `/odom` honest (both versions)

- **The wheels collide as spheres, not cylinders.** A cylinder lying on the floor gives Gazebo's
  physics an unsteady contact patch, so the wheels slipped on every turn: a 180° turn came out as
  about 138°, and `/odom` did not notice.
- **The castor collision balls sit 1 mm above the floor** (`castor_clearance`), so the drive
  wheels carry the robot's weight instead of the frictionless castors.
- The diff-drive plugin limits acceleration (0.5 m/s², 1.5 rad/s²), as real motors would, and
  publishes `/odom` at 50 Hz.

## Checks done

- `xacro` → `check_urdf` and `gz sdf -p`, for v1 and v2: both parse, with one tree rooted at
  `base_footprint`, and convert to SDF for Gazebo.
- v1 after the move into `urdf/v1/`: the generated URDF is the same, element for element, as before
  the move (apart from the mesh folder).
- Odometry against Gazebo's true pose, on a 35 m route with ten turns:
  v1 within 3 cm and 1°; v2 within 5 cm and 0.7° at every waypoint (the position gap is the delay
  between the two readings, along the direction of travel).
- v2 sits level: the wheels and the castor ball touch the floor, and the body tilts 0.4° onto the
  castor (its 1 mm gap).
- SLAM in `room.sdf`: with v1 the saved map is square, to scale, with both boxes in place, and
  slam_toolbox's pose matched the true pose to within 1 cm. With v2 the lidar sees all 360°,
  3.3–7 m from the middle of the room, and does not see the robot's own posts.
- Nav2 in `room.sdf` with `maps/room.yaml`, three goals in a row: (−3, 3), then (4, −4), where the
  straight line runs through the low box, then back to (0, 0). All three succeeded with both
  versions, in 30–55 s each, ending 5–10 cm from the goal by Gazebo's true pose, with no recovery
  spins and no collision-monitor stops.
