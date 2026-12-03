"""
Map a world with slam_toolbox while you drive the delivery bot around it.

Starts:  sim.launch.py (Gazebo, the robot, the bridge)  with world:=room.sdf by default
         slam_toolbox (online, async)                    config/slam_toolbox.yaml
         rviz2 with the map                              rviz/slam.rviz; rviz:=false to leave it out

Run it:  ros2 launch delivery_bot_bringup slam.launch.py
         ros2 launch delivery_bot_bringup slam.launch.py version:=v1   (the round v1 body)
Drive:   ros2 run teleop_twist_keyboard teleop_twist_keyboard
Save:    ros2 run nav2_map_server map_saver_cli -f ~/ros2_ws/src/delivery_bot/delivery_bot_bringup/maps/room \
           --ros-args -p use_sim_time:=true -p save_map_timeout:=10.0
"""

from launch import LaunchDescription
from launch.actions import DeclareLaunchArgument, GroupAction, IncludeLaunchDescription
from launch.actions import TimerAction
from launch.conditions import IfCondition
from launch.substitutions import LaunchConfiguration, PathJoinSubstitution
from launch_ros.actions import Node
from launch_ros.substitutions import FindPackageShare


def generate_launch_description():
    here = FindPackageShare('delivery_bot_bringup')

    return LaunchDescription([
        DeclareLaunchArgument('version', default_value='v2', choices=['v1', 'v2'],
                              description='Robot body: v2 = square (default), v1 = round SR500'),
        DeclareLaunchArgument('world', default_value='room.sdf',
                              description='The world to map: a file in worlds/'),
        DeclareLaunchArgument('gui', default_value='true', choices=['true', 'false'],
                              description='Open the Gazebo window'),
        DeclareLaunchArgument('rviz', default_value='true', choices=['true', 'false'],
                              description='Start RViz, showing the map as it grows'),
        DeclareLaunchArgument('slam_params_file',
                              default_value=PathJoinSubstitution(
                                  [here, 'config', 'slam_toolbox.yaml']),
                              description='slam_toolbox settings'),

        # The simulation, with its own RViz turned off: the map view below replaces it.
        # The group keeps rviz:=false inside sim.launch.py. Without it the value leaks back
        # into this file and the map view below never starts.
        GroupAction(scoped=True, actions=[
            IncludeLaunchDescription(
                PathJoinSubstitution([here, 'launch', 'sim.launch.py']),
                launch_arguments={'version': LaunchConfiguration('version'),
                                  'world': LaunchConfiguration('world'),
                                  'gui': LaunchConfiguration('gui'),
                                  'rviz': 'false'}.items()),
        ]),

        # slam_toolbox's own launch: it starts the node and takes it through
        # configure -> activate. It publishes /map and the map -> odom transform.
        # It starts 5 s after Gazebo, once /scan, /odom and the transforms are flowing.
        # The map stays a small patch until the robot moves: slam_toolbox marks a cell only when
        # two scans agree (min_pass_through: 2), and takes a new scan every 20 cm or 17 degrees.
        TimerAction(period=5.0, actions=[
            IncludeLaunchDescription(
                PathJoinSubstitution(
                    [FindPackageShare('slam_toolbox'), 'launch', 'online_async_launch.py']),
                launch_arguments={'slam_params_file': LaunchConfiguration('slam_params_file'),
                                  'use_sim_time': 'true'}.items()),
        ]),

        Node(
            package='rviz2',
            executable='rviz2',
            arguments=['-d', PathJoinSubstitution([here, 'rviz', 'slam.rviz'])],
            parameters=[{'use_sim_time': True}],
            condition=IfCondition(LaunchConfiguration('rviz')),
        ),
    ])
