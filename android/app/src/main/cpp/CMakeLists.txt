# Builds the outline's C code for Android (Dec 29, 2026): the iPhone and iPad app's own files, as they are (ios/App/App/Outline/),
# with outline_bridge.c, through which QuickOutline.java calls them.
cmake_minimum_required(VERSION 3.22.1)
project(outline C)

set(OUTLINE ${CMAKE_CURRENT_SOURCE_DIR}/../../../../../ios/App/App/Outline)
add_library(outline SHARED
    outline_bridge.c
    ${OUTLINE}/AutoShutter.c
    ${OUTLINE}/FrameReader.c
    ${OUTLINE}/MarkedPage.c
    ${OUTLINE}/PageKeeper.c
    ${OUTLINE}/PageOutline.c
    ${OUTLINE}/TwoPages.c)
target_include_directories(outline PRIVATE ${OUTLINE})
set_target_properties(outline PROPERTIES C_STANDARD 11 C_STANDARD_REQUIRED ON)
# (quick in every kind of build: the camera is of no use with a slow outline)
target_compile_options(outline PRIVATE -O2 -Wall -Wextra -Werror -fvisibility=hidden)
target_link_libraries(outline m)
