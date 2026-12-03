"""
Drive the delivery bot to goals on a saved map with Nav2.

Starts:  sim.launch.py (Gazebo, the robot, the bridge)  with world:=room.sdf by default
         Nav2: map_server + AMCL (localization),        config/nav2_params_<version>.yaml
               planner, controller, behaviours, ...
         rviz2 with Nav2's tools                         rviz:=false to leave it out

Run it:  ros2 launch delivery_bot_bringup navigation.launch.py
         ros2 launch delivery_bot_bringup navigation.launch.py version:=v1   (the round v1 body)
Use it:  in RViz, "Nav2 Goal" (top toolbar), then click and drag on the map where the robot
         should go and which way it should face.

The map must be of the world being simulated: map:= and world:= go together.
AMCL starts at the spawn pose (0, 0, 0). If the robot is somewhere else, use "2D Pose Estimate"
in RViz to tell it where it is.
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
    nav2 = FindPackageShare('nav2_bringup')

    return LaunchDescription([
        DeclareLaunchArgument('version', default_value='v2', choices=['v1', 'v2'],
                              description='Robot body: v2 = square (default), v1 = round SR500'),
        DeclareLaunchArgument('world', default_value='room.sdf',
                              description='The world to simulate: a file in worlds/'),
        DeclareLaunchArgument('map',
                              default_value=PathJoinSubstitution([here, 'maps', 'room.yaml']),
                              description='The saved map of that world (a .yaml from maps/)'),
        # Each body has its own settings (its footprint differs): config/nav2_params_<version>.yaml
        DeclareLaunchArgument('params_file',
                              default_value=PathJoinSubstitution(
                                  [here, 'config',
                                   ['nav2_params_', LaunchConfiguration('version'), '.yaml']]),
                              description='Nav2 settings'),
        DeclareLaunchArgument('gui', default_value='true', choices=['true', 'false'],
                              description='Open the Gazebo window'),
        DeclareLaunchArgument('rviz', default_value='true', choices=['true', 'false'],
                              description='Start RViz with the Nav2 tools'),

        # The simulation, with its own RViz turned off. The group keeps rviz:=false inside
        # sim.launch.py, so it does not switch off the RViz below as well.
        GroupAction(scoped=True, actions=[
            IncludeLaunchDescription(
                PathJoinSubstitution([here, 'launch', 'sim.launch.py']),
                launch_arguments={'version': LaunchConfiguration('version'),
                                  'world': LaunchConfiguration('world'),
                                  'gui': LaunchConfiguration('gui'),
                                  'rviz': 'false'}.items()),
        ]),

        # Nav2, 5 s later so Gazebo is running and the first scans and /odom are there.
        TimerAction(period=5.0, actions=[
            GroupAction(scoped=True, actions=[
                IncludeLaunchDescription(
                    PathJoinSubstitution([nav2, 'launch', 'bringup_launch.py']),
                    launch_arguments={'map': LaunchConfiguration('map'),
                                      'params_file': LaunchConfiguration('params_file'),
                                      'use_sim_time': 'true',
                                      'autostart': 'true'}.items()),
            ]),
        ]),

        Node(
            package='rviz2',
            executable='rviz2',
            arguments=['-d', PathJoinSubstitution([nav2, 'rviz', 'nav2_default_view.rviz'])],
            parameters=[{'use_sim_time': True}],
            condition=IfCondition(LaunchConfiguration('rviz')),
        ),
    ])
