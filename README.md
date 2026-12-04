# Group One — ASAP

**Demo video:** [watch on Google Drive](https://drive.google.com/file/d/1j9KEOY7EN_0Fge2DoQ81SDG30YhOimYa/view?usp=sharing)

| Folder | What it holds |
|---|---|
| [`ros2_ws/`](ros2_ws/) | ROS 2 Jazzy workspace. [`ros2_ws/src/delivery_bot`](ros2_ws/src/delivery_bot/) is the delivery robot: model, Gazebo simulation, SLAM mapping and Nav2 navigation. Its README covers building and running it. Two bodies: **v2** (square, the default) and **v1** (round SR500), chosen with `version:=v1` on any launch file. |
| [`cad/`](cad/) | The CAD parts of both bodies: `cad/v2` (the other group's v3 base and our nithub decks) and `cad/v1` (the round SR500). |
| [`web/`](web/) | The hotel web app (Next.js + Supabase): front-desk check-in with QR + PIN, the guest's phone menu and live tracker, the staff dashboard with the robot fleet and theft alerts, hotel admin, and a robot simulator. [`web/README.md`](web/README.md) covers running it and the demo script. |

## Requirements (ROS)

- **Ubuntu 24.04** with **ROS 2 Jazzy** and **Gazebo Harmonic** (`ros-jazzy-desktop` and
  `ros-jazzy-ros-gz`).
- The ROS packages the robot uses: `slam_toolbox`, `nav2_bringup`, `ros_gz` and
  `teleop_twist_keyboard`. After cloning, this installs whatever is missing:

  ```bash
  cd group-one-asap/ros2_ws
  sudo rosdep init   # only the first time rosdep is used on the machine; skip if it says it already exists
  rosdep update
  rosdep install --from-paths src --ignore-src -y
  ```

- **A reasonably free computer.** Gazebo + Nav2 + RViz together need several CPU cores. Run **one
  simulation at a time**, and close heavy apps (browsers with many tabs, other simulations) first.
  On an overloaded machine Nav2's controller falls behind, and the robot stalls with
  `Failed to make progress` or spins in place.

## Quick start (ROS)

```bash
git clone https://github.com/Ayom04/group-one-asap.git
cd group-one-asap/ros2_ws
source /opt/ros/jazzy/setup.bash
colcon build          # always build from ros2_ws, not from inside src/
source install/setup.bash
ros2 launch delivery_bot_bringup slam.launch.py         # make a map while you drive
ros2 launch delivery_bot_bringup navigation.launch.py   # click a goal in RViz, it drives there
```

Each new terminal needs `source /opt/ros/jazzy/setup.bash` and `source install/setup.bash` (from
`ros2_ws`) before any `ros2` command. Step-by-step use of each launch, and what to expect, is in
[`ros2_ws/src/delivery_bot/README.md`](ros2_ws/src/delivery_bot/README.md).
