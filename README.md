# Group One — ASAP

| Folder | What it holds |
|---|---|
| [`ros2_ws/`](ros2_ws/) | ROS 2 Jazzy workspace. [`ros2_ws/src/delivery_bot`](ros2_ws/src/delivery_bot/) is the SR500 delivery robot: model, Gazebo simulation and SLAM mapping. Its README covers building and running it. |

## Quick start (ROS)

```bash
git clone https://github.com/Ayom04/group-one-asap.git
cd group-one-asap/ros2_ws
source /opt/ros/jazzy/setup.bash
colcon build
source install/setup.bash
ros2 launch delivery_bot_bringup slam.launch.py
```
