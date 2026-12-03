cmake_minimum_required(VERSION 3.8)
project(delivery_bot_description)

find_package(ament_cmake REQUIRED)

# Copy the model, the meshes, the launch file and the RViz setup into install/.
install(
  DIRECTORY urdf meshes launch rviz
  DESTINATION share/${PROJECT_NAME}
)

ament_package()
