#pragma once

#include <cstdint>
#include <string>
#include <vector>

namespace cdio_addon {

constexpr uint32_t CD_BYTES_PER_SECTOR{2352U};
constexpr double CD_SECTORS_PER_SECOND{75.0};
constexpr int32_t MAX_BATCH_SECTORS{200};

struct CdDriveInfo {
    std::string path{};
    std::string vendor{};
    std::string model{};
    bool hasDisc{false};
};

struct CdTrackToc {
    uint32_t trackNumber{0U};
    int32_t startLsn{0};
    int32_t endLsn{0};
    int32_t startLba{0};
    uint32_t sectors{0U};
    double duration{0.0};
    std::string title{};
    std::string performer{};
};

struct CdDriveState {
    std::string drivePath{};
    bool hasDrive{false};
    bool hasDisc{false};
    bool mediaChanged{false};
};

struct CdToc {
    std::string drivePath{};
    uint32_t firstTrack{0U};
    uint32_t lastTrack{0U};
    int32_t leadoutLba{0};
    std::string discTitle{};
    std::string discPerformer{};
    std::vector<CdTrackToc> tracks{};
};

std::vector<CdDriveInfo> listDrives();
CdDriveState checkDriveState(const std::string& requestedDrive);
CdToc readToc(const std::string& requestedDrive);
std::vector<uint8_t> readAudioSectors(
    const std::string& drivePath,
    int32_t startLsn,
    int32_t sectorCount
);
void closeDrive(const std::string& drivePath);
void ejectDrive(const std::string& requestedDrive);

} // namespace cdio_addon
