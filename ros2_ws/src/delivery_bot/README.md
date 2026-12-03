# SR500 Delivery Bot (ROS 2 Jazzy)

A round, two-deck, differential-drive delivery robot, 240 mm across and about 0.27 m tall, with a
cargo compartment under a lid and a 360° lidar on top. The model is built in URDF/xacro from the
SR500 Bot Assembly STL parts and runs in Gazebo Harmonic.

## Packages

| Package | What it holds |
|---|---|
| `delivery_bot_description` | The robot model (xacro), STL meshes, and an RViz-only launch with joint sliders |
| `delivery_bot_bringup` | Gazebo launch, worlds (`empty.sdf`, `room.sdf`), ROS–Gazebo bridge config, RViz configs, SLAM (slam_toolbox) and navigation (Nav2) launches and configs, saved maps |

```
delivery_bot/
├── delivery_bot_description/
│   ├── urdf/
│   │   ├── delivery_bot.urdf.xacro     top file: includes the rest, calls the macros
│   │   ├── base/delivery_bot_base.xacro    lower plate, battery, decks, skins, cargo tray, lid, lidar ring
│   │   ├── wheels/delivery_bot_wheels.xacro drive wheels and ball castors
│   │   ├── sensors/delivery_bot_lidar.xacro lidar
│   │   ├── delivery_bot.gazebo.xacro   friction, diff-drive, joint states, lidar sensor
│   │   ├── inertia.xacro               box / cylinder / sphere inertia macros
│   │   └── materials.xacro
│   ├── meshes/                         10 STL parts (millimetres)
│   ├── launch/display.launch.py
│   └── rviz/delivery_bot.rviz
└── delivery_bot_bringup/
    ├── launch/sim.launch.py            Gazebo + robot + bridge
    ├── launch/slam.launch.py           sim + slam_toolbox, to build a map
    ├── launch/navigation.launch.py     sim + Nav2 on a saved map: click a goal, it drives there
    ├── config/bridge.yaml  config/slam_toolbox.yaml  config/nav2_params.yaml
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
ros2 launch delivery_bot_description display.launch.py
```

Simulate in Gazebo (with RViz):

```bash
ros2 launch delivery_bot_bringup sim.launch.py                    # empty world
ros2 launch delivery_bot_bringup sim.launch.py world:=room.sdf    # room with walls
```

Options: `gui:=false` (no Gazebo window), `rviz:=false`, and `x`, `y`, `z`, `yaw` for the spawn pose.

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
the robot moves: slam_toolbox takes a new scan every 20 cm or 17° of travel. Go slowly and pass every
wall and obstacle at least once:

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
is 10 × 10 m, and both boxes are in place. When it was made, slam_toolbox's estimate of the robot's
pose matched Gazebo's true pose to within 1 cm.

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

1. Click **Nav2 Goal** in RViz's top toolbar.
2. Click on the map where the robot should go, and drag to set which way it should face.

The robot plans a path around the walls and boxes (green line), and drives there. Click a new goal
at any time to change its mind.

- **Where it thinks it is:** AMCL matches the lidar to the map. It starts at the spawn pose
  (0, 0, facing +X), so no "2D Pose Estimate" is needed. If you move the robot by hand in Gazebo, or
  spawn it elsewhere, use **2D Pose Estimate** in RViz to show it where it is.
- **Map and world go together:** the default is `room.sdf` with `maps/room.yaml`. For another world,
  make its map first (above), then run
  `ros2 launch delivery_bot_bringup navigation.launch.py world:=<world>.sdf map:=<full path to its .yaml>`.
- Options: `gui:=false`, `rviz:=false`, `params_file:=...`.

The settings are in `config/nav2_params.yaml`, which starts from Nav2's defaults (MPPI controller,
NavFn planner, collision monitor). Lines changed for this robot are marked `# bot`:

| Setting | Value | Why |
|---|---|---|
| Base frame | `base_footprint` | The robot's root frame |
| Robot radius / inflation | 0.13 m / 0.35 m | The body is 0.24 m across |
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

Frames follow REP 103 (X forward, Y left, Z up). TF tree:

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

### How the STL parts were placed

- The STLs are in millimetres, so every mesh uses `scale="0.001 0.001 0.001"`.
- Each part was exported at its own origin, not in assembly position, so the xacro files stack them
  using the heights above.
- The CAD front (the side with the sensor openings in the upper skin) is its −Y, so every mesh is
  turned 90° about Z to face ROS +X.
- The upper skin was exported with its centre at (121.98, 126.39) mm. Its visual origin moves it back
  to the robot's centre.

### Assumptions

The assembly does not include wheels, motors or a lidar, so these are simple shapes sized to fit
the printed parts:

| Item | Value | Why |
|---|---|---|
| Drive wheels | 65 mm diameter, 26 mm wide (TT-motor wheel) | Fit the lower plate's 75 × 37 mm cut-outs |
| Wheel separation | 0.19 m | The cut-outs are centred 95 mm from the middle |
| Ride height | 51 mm to the underside of the plate | Castor riser 39 mm + shim 2 mm + ball castor ~10 mm |
| Castors | Front and rear, 85 mm from the centre | Mounting holes in the lower plate |
| Lidar | Cylinder, 70 mm diameter, 40 mm tall (about an RPLIDAR A1) | Sits on the printed lidar ring |
| Masses | ~2.2 kg in total, estimated per part | Approximate: printed parts plus battery |

Collision uses simple shapes: one cylinder for the body, a cylinder for the lidar, and spheres for
the wheels and the castor balls. That keeps the simulation fast and stable. Two details keep
`/odom` true to how the robot really moves:

- **The wheels collide as spheres, not cylinders.** A cylinder lying on the floor gives Gazebo's
  physics an unsteady contact patch, so the wheels slipped on every turn: a 180° turn came out as
  about 138°, and `/odom` did not notice. With spheres, after a 35 m route with ten turns, `/odom`
  is within 3 cm and 1° of the true pose.
- **The castor collision balls sit 1 mm above the floor** (`castor_clearance`), so the drive
  wheels carry the robot's weight instead of the frictionless castors.

The diff-drive plugin also limits acceleration (0.5 m/s², 1.5 rad/s²), as real motors would.

To change the wheel size, ride height or castor position, edit the properties at the top of
`urdf/wheels/delivery_bot_wheels.xacro` and `urdf/base/delivery_bot_base.xacro`, then rebuild.

## Checks done

- `xacro` → `check_urdf`: the URDF parses, with a single tree rooted at `base_footprint`.
- `gz sdf -p`: the URDF converts to SDF for Gazebo.
- In a headless Gazebo run, the lidar publishes on `/scan`. Driving at 0.2 m/s for 8 s gave
  1.60 m of travel on `/odom`, in a straight line.
- Odometry against Gazebo's true pose, on a 35 m route with ten turns: within 3 cm and 1° at every
  waypoint.
- SLAM in `room.sdf`, driving the same route: the saved map is square, to scale, with both boxes in
  place, and slam_toolbox's pose matched the true pose to within 1 cm.
- Nav2 in `room.sdf` with `maps/room.yaml`, three goals in a row: (−3, 3), then (4, −4), where the
  straight line runs through the low box, then back to (0, 0). All three succeeded, in 30–50 s each,
  ending 7–12 cm from the goal by Gazebo's true pose. No recovery spins and no collision-monitor
  stops.
