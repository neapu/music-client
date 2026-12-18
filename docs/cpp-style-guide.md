# C++ 编程规范指南（C++23）

本规范适用于本仓库下所有 C++ 原生模块（如 `native/cd-native/`）及后续新增 C++ 代码，旨在保证代码风格一致、跨平台可维护、线程安全且易于审阅。

---

## 1. 语言标准与文件组织

- **语言标准**：统一使用 **C++23**（CMake 配置 `CMAKE_CXX_STANDARD 23`、`CMAKE_CXX_STANDARD_REQUIRED ON`、`CMAKE_CXX_EXTENSIONS OFF`）。
- **文件后缀**：
  - 源文件统一使用 **`.cpp`**（禁止 `.cc` / `.cxx`）
  - 头文件统一使用 **`.h`**（禁止 `.hpp` / `.hxx`）
- **文件名**：小写下划线（`lower_snake_case`），例如 `cd_reader.h`、`cd_reader.cpp`、`pcm_session.cpp`。
- **头文件防重包含**：统一在首行使用 `#pragma once`。
- **依赖管理**：
  - Windows：通过 CMake 模块（如 `cmake/libcdio.cmake`）使用 `FetchContent_Declare` 拉取上游源码静态编译，尽量避免散落运行时 DLL；
  - Linux / macOS：优先使用 `pkg-config`（`find_package(PkgConfig REQUIRED)`）。

---

## 2. 命名规范

| 实体类别                                                           | 命名规则                               | 示例                                                       |
| ------------------------------------------------------------------ | -------------------------------------- | ---------------------------------------------------------- |
| 类型名（`class` / `struct` / `enum` / `using` / `concept`）        | **大驼峰（`PascalCase`）**             | `CdDriveInfo`、`PcmReadSession`、`DriveEventType`          |
| 函数名 / 方法名 / 局部变量 / 参数名                                | **小驼峰（`camelCase`）**              | `readDiscToc`、`startWatcher`、`sectorCount`               |
| 类成员变量（非静态）                                               | **`m_` + 小驼峰**                      | `m_driveId`、`m_isCancelled`、`m_workerThread`             |
| 全局变量（跨翻译单元或命名空间作用域非 const/constexpr 变量）      | **`g_` + 小驼峰**                      | `g_watcherInstance`、`g_globalMutex`                       |
| 静态变量（文件内 `static`、函数内 `static`、类 `static` 成员变量） | **`s_` + 小驼峰**                      | `s_windowClassName`、`s_instanceCount`                     |
| 宏与编译期常量（`#define`、`constexpr`、`consteval`、枚举常量）    | **全大写下划线（`UPPER_SNAKE_CASE`）** | `CD_BYTES_PER_SECTOR`、`MAX_BATCH_SECTORS`、`NAPI_VERSION` |
| 命名空间                                                           | **小写下划线（`lower_snake_case`）**   | `namespace cd_native`、`namespace platform_watcher`        |

> **说明**：纯 POD 聚合结构体（如 DTO `struct CdDriveInfo`）的公开数据成员不加 `m_` 前缀（如 `id`、`isReady`）。

---

## 3. 花括号与控制流规范

### 3.1 花括号换行规则

- **函数实现的花括号必须换行（Allman 风格）**：函数签名的右括号 `)` / `const` / `noexcept` / `override` 后换行再写 `{`。
- **其他所有花括号一律不换行（K&R / 1TBS 风格）**：包括 `namespace`、`class`、`struct`、`enum`、`if` / `else`、`for`、`while`、`do`、`switch`、`try` / `catch`、Lambda 表达式等。

### 3.2 强制花括号原则

- **所有 `if` / `else` / `for` / `while` / `switch` 必须始终使用花括号 `{ ... }`**，哪怕分支内只有单行语句（禁止无括号的单行 `if (cond) return;`）。

### 3.3 正确示例

```cpp
#pragma once

#include <atomic>
#include <cstdint>
#include <string>
#include <vector>

namespace cd_native {

constexpr uint32_t CD_BYTES_PER_SECTOR{2352U};
constexpr uint32_t PCM_BATCH_SECTORS{26U};

enum class DriveEventReason : uint8_t {
    INITIAL = 0,
    ARRIVAL = 1,
    REMOVED = 2,
    CHANGED = 3
};

struct CdDriveInfo {
    std::string id{};
    std::string name{};
    std::string label{};
    bool isReady{false};
    bool hasAudioTracks{false};
    uint32_t audioTrackCount{0U};
};

class PcmReadSession {
public:
    explicit PcmReadSession(std::string driveId)
        : m_driveId{std::move(driveId)}
    {
    }

    void cancel()
    {
        if (m_isCancelled.exchange(true)) {
            return;
        }
        stopWorker();
    }

private:
    void stopWorker();

    std::string m_driveId;
    std::atomic<bool> m_isCancelled{false};
    static uint32_t s_activeSessionCount;
};

} // namespace cd_native
```

### 3.4 错误示例（禁止写法）

```cpp
// ❌ 错误：函数实现花括号未换行
void cancel() {
    // ❌ 错误：单行 if 缺少花括号
    if (m_isCancelled) return;
}

// ❌ 错误：类或 if 的花括号换了行
class BadClass
{
public:
    void check(int value)
    {
        if (value > 0)
        {
            // ...
        }
    }
};

// ❌ 错误：常量未全大写、成员变量无 m_ 前缀
constexpr int maxRetry = 3;
struct bad_info {
    std::string drive_id;
};
```

---

## 4. 现代 C++23 与 Node-API 工程约定

1. **统一花括号初始化（`{}`）**：所有局部变量、常量、结构体/类成员默认初始值及构造函数成员初始化列表统一使用花括号 `{}`（例如 `int32_t count{0};`、`bool isReady{false};`、`: m_driveId{std::move(driveId)}`），防止隐式窄化转换并保持初始化风格一致（注意 `std::vector` 按长度构造等会与 `std::initializer_list` 歧义的场合除外，或使用显式构造/赋值后 `resize`）。
2. **RAII 资源管理**：所有 C 库句柄（如 `CdIo_t*`、Win32 `HANDLE`、Linux 文件描述符、macOS `CFTypeRef`）必须使用 `std::unique_ptr` 自定义 deleter 或轻量 RAII 封装类管理，杜绝异常路径或提前返回导致的泄漏。
3. **明确整宽与类型安全**：涉及扇区号（LBA/LSN）、字节长度、缓冲区大小时优先使用 `<cstdint>` 固定宽度类型（`int32_t`、`uint32_t`、`size_t`）及 `std::span`。
4. **跨线程回调安全**：C++ 后台工作线程（设备监听线程、PCM 读取线程）严禁直接访问 V8 / `Napi::Env`，必须通过 `Napi::ThreadSafeFunction` 将数据安全投递到 JS 主线程，且在模块停止或取消时保证 `Release()` / `Abort()` 并 `join()` 所有后台线程。
5. **自动格式化**：`native/cd-native/.clang-format` 已配置精确匹配本规范的花括号与缩进规则，提交前可用 `clang-format -i` 格式化。
