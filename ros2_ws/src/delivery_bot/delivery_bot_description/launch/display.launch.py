"""
display.launch.py: shows delivery_bot in RViz, no Gazebo.

Starts:  robot_state_publisher      reads the model, publishes /robot_description and /tf
         joint_state_publisher_gui  sliders that publish /joint_states   (gui:=false: leave out)
         rviz2                      draws the robot

Run it:  ros2 launch delivery_bot_description display.launch.py
         ros2 launch delivery_bot_description display.launch.py version:=v1   (the round v1 body)
"""

from launch import LaunchDescription
from launch.actions import DeclareLaunchArgument
from launch.conditions import IfCondition, UnlessCondition
from launch.substitutions import Command, LaunchConfiguration, PathJoinSubstitution
from launch_ros.actions import Node
from launch_ros.parameter_descriptions import ParameterValue
from launch_ros.substitutions import FindPackageShare


def generate_launch_description():
    share = FindPackageShare('delivery_bot_description')
    model = PathJoinSubstitution([share, 'urdf', 'delivery_bot.urdf.xacro'])
    rviz_config = PathJoinSubstitution([share, 'rviz', 'delivery_bot.rviz'])

    # Run `xacro <file> version:=...` and hand its output (plain URDF text) to robot_state_publisher.
    robot_description = ParameterValue(
        Command(['xacro ', model, ' version:=', LaunchConfiguration('version')]), value_type=str)

    return LaunchDescription([
        DeclareLaunchArgument('version', default_value='v2', choices=['v1', 'v2'],
                              description='Robot body: v2 = square (default), v1 = round SR500'),
        DeclareLaunchArgument('gui', default_value='true', choices=['true', 'false'],
                              description='Start the joint_state_publisher_gui sliders'),
        Node(
            package='robot_state_publisher',
            executable='robot_state_publisher',
            parameters=[{'robot_description': robot_description}],
        ),
        Node(
            package='joint_state_publisher_gui',
            executable='joint_state_publisher_gui',
            condition=IfCondition(LaunchConfiguration('gui')),
        ),
        # Without the sliders, still publish the wheel joints so RViz can place the wheels.
        Node(
            package='joint_state_publisher',
            executable='joint_state_publisher',
            condition=UnlessCondition(LaunchConfiguration('gui')),
        ),
        Node(
            package='rviz2',
            executable='rviz2',
            arguments=['-d', rviz_config],
        ),
    ])
