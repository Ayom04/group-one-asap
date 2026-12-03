"""
delivery_bot in Gazebo Harmonic.

Starts:  Gazebo (gz sim) with a world   world:=room.sdf for another; gui:=false: no window
         robot_state_publisher            the model, on simulated time
         ros_gz_sim create                puts the robot into the world at x, y, z, yaw
         ros_gz_bridge                    topics between Gazebo and ROS (config/bridge.yaml)
         rviz2                            rviz:=false to leave it out

Run it:  ros2 launch delivery_bot_bringup sim.launch.py
         ros2 launch delivery_bot_bringup sim.launch.py version:=v1   (the round v1 body)
         ros2 launch delivery_bot_bringup sim.launch.py world:=room.sdf
Drive:   ros2 run teleop_twist_keyboard teleop_twist_keyboard
"""

from launch import LaunchDescription
from launch.actions import AppendEnvironmentVariable, DeclareLaunchArgument
from launch.actions import IncludeLaunchDescription
from launch.conditions import IfCondition, UnlessCondition
from launch.substitutions import Command, LaunchConfiguration, PathJoinSubstitution
from launch_ros.actions import Node
from launch_ros.parameter_descriptions import ParameterValue
from launch_ros.substitutions import FindPackageShare


def generate_launch_description():
    description = FindPackageShare('delivery_bot_description')
    here = FindPackageShare('delivery_bot_bringup')
    model = PathJoinSubstitution([description, 'urdf', 'delivery_bot.urdf.xacro'])
    world = LaunchConfiguration('world')
    gz_launch = PathJoinSubstitution(
        [FindPackageShare('ros_gz_sim'), 'launch', 'gz_sim.launch.py'])

    robot_description = ParameterValue(
        Command(['xacro ', model, ' version:=', LaunchConfiguration('version')]), value_type=str)

    return LaunchDescription([
        DeclareLaunchArgument('version', default_value='v2', choices=['v1', 'v2'],
                              description='Robot body: v2 = square (default), v1 = round SR500'),
        DeclareLaunchArgument('world', default_value='empty.sdf',
                              description='A file in worlds/, or one of Gazebo\'s own worlds'),
        DeclareLaunchArgument('gui', default_value='true', choices=['true', 'false'],
                              description='Open the Gazebo window'),
        DeclareLaunchArgument('rviz', default_value='true', choices=['true', 'false'],
                              description='Start RViz'),
        # Where the robot appears: the pose of base_footprint in the world.
        DeclareLaunchArgument('x', default_value='0.0'),
        DeclareLaunchArgument('y', default_value='0.0'),
        DeclareLaunchArgument('z', default_value='0.02', description='Height to drop from'),
        DeclareLaunchArgument('yaw', default_value='0.0', description='Heading, radians'),

        # Gazebo looks for world files in these folders, so world:=room.sdf finds worlds/room.sdf.
        AppendEnvironmentVariable('GZ_SIM_RESOURCE_PATH',
                                  PathJoinSubstitution([here, 'worlds'])),
        # The meshes: package://delivery_bot_description/... reaches Gazebo as
        # model://delivery_bot_description/..., which it looks for in this folder (install/share).
        AppendEnvironmentVariable('GZ_SIM_RESOURCE_PATH',
                                  PathJoinSubstitution([description, '..'])),

        IncludeLaunchDescription(
            gz_launch, condition=IfCondition(LaunchConfiguration('gui')),
            launch_arguments={'gz_args': ['-r ', world]}.items()),
        IncludeLaunchDescription(  # no window: server only, drawing sensors off-screen
            gz_launch, condition=UnlessCondition(LaunchConfiguration('gui')),
            launch_arguments={'gz_args': ['-r -s --headless-rendering ', world]}.items()),
        Node(
            package='robot_state_publisher',
            executable='robot_state_publisher',
            parameters=[{'robot_description': robot_description, 'use_sim_time': True}],
        ),
        Node(
            package='ros_gz_sim',
            executable='create',
            arguments=['-topic', 'robot_description', '-name', 'delivery_bot',
                       '-x', LaunchConfiguration('x'), '-y', LaunchConfiguration('y'),
                       '-z', LaunchConfiguration('z'), '-Y', LaunchConfiguration('yaw')],
        ),
        Node(
            package='ros_gz_bridge',
            executable='parameter_bridge',
            parameters=[{'config_file': PathJoinSubstitution([here, 'config', 'bridge.yaml']),
                         'use_sim_time': True}],
        ),
        Node(
            package='rviz2',
            executable='rviz2',
            arguments=['-d', PathJoinSubstitution([here, 'rviz', 'sim.rviz'])],
            parameters=[{'use_sim_time': True}],
            condition=IfCondition(LaunchConfiguration('rviz')),
        ),
    ])
