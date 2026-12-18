if(POLICY CMP0169)
  cmake_policy(SET CMP0169 OLD)
endif()

include(FetchContent)

FetchContent_Declare(
  libcdio
  GIT_REPOSITORY https://github.com/libcdio/libcdio.git
  GIT_TAG        2.2.0
  GIT_SHALLOW    TRUE
)

FetchContent_GetProperties(libcdio)
if(NOT libcdio_POPULATED)
  FetchContent_Populate(libcdio)
endif()

set(LIBCDIO_GEN_DIR "${CMAKE_CURRENT_BINARY_DIR}/libcdio_gen")
file(MAKE_DIRECTORY "${LIBCDIO_GEN_DIR}/cdio")

# Generate MSVC shim unistd.h required by libcdio/include/cdio/types.h
file(WRITE "${LIBCDIO_GEN_DIR}/unistd.h"
"#ifndef LIBCDIO_MSVC_UNISTD_H_
#define LIBCDIO_MSVC_UNISTD_H_
#include <io.h>
#include <process.h>
#include <direct.h>
#include <BaseTsd.h>
#ifndef _MODE_T_
#define _MODE_T_
typedef int mode_t;
#endif
#ifndef _SSIZE_T_DEFINED
#define _SSIZE_T_DEFINED
typedef SSIZE_T ssize_t;
#endif
#ifndef F_OK
#define F_OK 0
#define W_OK 2
#define R_OK 4
#define X_OK 0
#endif
#endif
")

# Generate cdio/version.h
file(WRITE "${LIBCDIO_GEN_DIR}/cdio/version.h"
"#ifndef CDIO_VERSION_H_
#define CDIO_VERSION_H_
#define CDIO_VERSION \"2.2.0\"
#define LIBCDIO_VERSION_NUM 20200
#endif
")

# Generate cdio/cdio_config.h
file(WRITE "${LIBCDIO_GEN_DIR}/cdio/cdio_config.h"
"#ifndef CDIO_CONFIG_H_
#define CDIO_CONFIG_H_
#define HAVE_WIN32_CDROM 1
#define HAVE_WINDOWS_H 1
#define HAVE_WINIOCTL_H 1
#define HAVE_NTDDCDRM_H 1
#define HAVE_NTDDSCSI_H 1
#define HAVE_STDIO_H 1
#define HAVE_STDINT_H 1
#define HAVE_INTTYPES_H 1
#define HAVE_STDBOOL_H 1
#define HAVE_STDLIB_H 1
#define HAVE_STRING_H 1
#define HAVE_SYS_STAT_H 1
#define HAVE_SYS_TYPES_H 1
#define HAVE_ERRNO_H 1
#define HAVE_FCNTL_H 1
#define HAVE_LIMITS_H 1
#define HAVE_MEMORY_H 1
#define HAVE_SNPRINTF 1
#define HAVE_VSNPRINTF 1
#define EXTERNAL_LIBCDIO_CONFIG_H 1
#define LIBCDIO_BIG_ENDIAN 0
#define SIZEOF_INT 4
#define SIZEOF_LONG 4
#define SIZEOF_LONG_LONG 8
#define SIZEOF_SHORT 2
#define SIZEOF_VOIDP 8
#define CDIO_PREFIX \"\"
#endif
")

# Generate config.h for libcdio internal C sources
file(WRITE "${LIBCDIO_GEN_DIR}/config.h"
"#ifndef LIBCDIO_INTERNAL_CONFIG_H_
#define LIBCDIO_INTERNAL_CONFIG_H_
#include <windows.h>
#include <cdio/cdio_config.h>
#define PACKAGE \"libcdio\"
#define PACKAGE_NAME \"libcdio\"
#define PACKAGE_VERSION \"2.2.0\"
#define VERSION \"2.2.0\"
#define HOST_ARCH \"x86_64-pc-win32\"
#define HAVE_CHDIR 1
#define HAVE_STRTOLL 1
#define HAVE_STRTOULL 1
#define HAVE_MEMCPY 1
#define HAVE_MEMSET 1
#define HAVE_STRDUP 1
#define _CRT_SECURE_NO_WARNINGS 1
#define _CRT_NONSTDC_NO_DEPRECATE 1
#ifdef _MSC_VER
#include <unistd.h>
#ifndef strcasecmp
#define strcasecmp _stricmp
#endif
#ifndef strncasecmp
#define strncasecmp _strnicmp
#endif
#ifndef __PRETTY_FUNCTION__
#define __PRETTY_FUNCTION__ __FUNCSIG__
#endif
#endif
#endif
")

set(LIBCDIO_DRIVER_DIR "${libcdio_SOURCE_DIR}/lib/driver")

set(LIBCDIO_SOURCES
  "${LIBCDIO_DRIVER_DIR}/_cdio_generic.c"
  "${LIBCDIO_DRIVER_DIR}/_cdio_stdio.c"
  "${LIBCDIO_DRIVER_DIR}/_cdio_stream.c"
  "${LIBCDIO_DRIVER_DIR}/abs_path.c"
  "${LIBCDIO_DRIVER_DIR}/aix.c"
  "${LIBCDIO_DRIVER_DIR}/audio.c"
  "${LIBCDIO_DRIVER_DIR}/cd_types.c"
  "${LIBCDIO_DRIVER_DIR}/cdio.c"
  "${LIBCDIO_DRIVER_DIR}/cdtext.c"
  "${LIBCDIO_DRIVER_DIR}/device.c"
  "${LIBCDIO_DRIVER_DIR}/disc.c"
  "${LIBCDIO_DRIVER_DIR}/ds.c"
  "${LIBCDIO_DRIVER_DIR}/FreeBSD/freebsd.c"
  "${LIBCDIO_DRIVER_DIR}/FreeBSD/freebsd_cam.c"
  "${LIBCDIO_DRIVER_DIR}/FreeBSD/freebsd_ioctl.c"
  "${LIBCDIO_DRIVER_DIR}/gnu_linux.c"
  "${LIBCDIO_DRIVER_DIR}/image/bincue.c"
  "${LIBCDIO_DRIVER_DIR}/image/cdrdao.c"
  "${LIBCDIO_DRIVER_DIR}/image/nrg.c"
  "${LIBCDIO_DRIVER_DIR}/image_common.c"
  "${LIBCDIO_DRIVER_DIR}/logging.c"
  "${LIBCDIO_DRIVER_DIR}/memory.c"
  "${LIBCDIO_DRIVER_DIR}/mmc/mmc.c"
  "${LIBCDIO_DRIVER_DIR}/mmc/mmc_hl_cmds.c"
  "${LIBCDIO_DRIVER_DIR}/mmc/mmc_ll_cmds.c"
  "${LIBCDIO_DRIVER_DIR}/mmc/mmc_util.c"
  "${LIBCDIO_DRIVER_DIR}/MSWindows/aspi32.c"
  "${LIBCDIO_DRIVER_DIR}/MSWindows/win32.c"
  "${LIBCDIO_DRIVER_DIR}/MSWindows/win32_ioctl.c"
  "${LIBCDIO_DRIVER_DIR}/netbsd.c"
  "${LIBCDIO_DRIVER_DIR}/osx.c"
  "${LIBCDIO_DRIVER_DIR}/read.c"
  "${LIBCDIO_DRIVER_DIR}/realpath.c"
  "${LIBCDIO_DRIVER_DIR}/sector.c"
  "${LIBCDIO_DRIVER_DIR}/solaris.c"
  "${LIBCDIO_DRIVER_DIR}/track.c"
  "${LIBCDIO_DRIVER_DIR}/utf8.c"
  "${LIBCDIO_DRIVER_DIR}/util.c"
)

add_library(cdio_static STATIC ${LIBCDIO_SOURCES})

target_include_directories(cdio_static
  PUBLIC
    "${LIBCDIO_GEN_DIR}"
    "${libcdio_SOURCE_DIR}/include"
  PRIVATE
    "${LIBCDIO_DRIVER_DIR}"
    "${LIBCDIO_DRIVER_DIR}/image"
    "${LIBCDIO_DRIVER_DIR}/mmc"
    "${LIBCDIO_DRIVER_DIR}/MSWindows"
)

target_compile_definitions(cdio_static PRIVATE
  HAVE_CONFIG_H=1
  _CRT_SECURE_NO_WARNINGS=1
  _CRT_NONSTDC_NO_DEPRECATE=1
)

if(MSVC)
  target_compile_options(cdio_static PRIVATE /W0)
endif()

target_link_libraries(cdio_static PUBLIC winmm)
