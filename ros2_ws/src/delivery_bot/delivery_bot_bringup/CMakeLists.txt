cmake_minimum_required(VERSION 3.8)
project(delivery_bot_bringup)

find_package(ament_cmake REQUIRED)

# Copy the launch files, worlds, configs, RViz setups and saved maps into install/.
install(
  DIRECTORY launch worlds config rviz maps
  DESTINATION share/${PROJECT_NAME}
)

ament_package()
