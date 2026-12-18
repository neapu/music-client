#include "cd_reader.h"

#include <cdio/cdio.h>
#include <cdio/cdtext.h>
#include <cdio/mmc.h>

#include <algorithm>
#include <cctype>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <unordered_map>

namespace cdio_addon {

namespace {

constexpr int32_t ENHANCED_CD_SESSION_GAP_SECTORS{11400};

struct CdIoDeleter {
    void operator()(CdIo_t* handle) const noexcept
    {
        if (handle != nullptr) {
            cdio_destroy(handle);
        }
    }
};

struct DeviceListDeleter {
    void operator()(char** deviceList) const noexcept
    {
        if (deviceList != nullptr) {
            cdio_free_device_list(deviceList);
        }
    }
};

using CdIoPtr = std::unique_ptr<CdIo_t, CdIoDeleter>;
using DeviceListPtr = std::unique_ptr<char*, DeviceListDeleter>;

std::mutex g_driveMutex{};
std::unordered_map<std::string, CdIoPtr> g_openDrives{};

std::string trimString(const char* raw)
{
    if (raw == nullptr) {
        return {};
    }
    std::string text{raw};
    auto isNotSpace{[](unsigned char ch) {
        return std::isspace(ch) == 0;
    }};
    text.erase(text.begin(), std::find_if(text.begin(), text.end(), isNotSpace));
    text.erase(std::find_if(text.rbegin(), text.rend(), isNotSpace).base(), text.end());
    return text;
}

std::string resolveDrivePath(const std::string& requestedDrive)
{
    if (!requestedDrive.empty() && requestedDrive != "auto") {
        return requestedDrive;
    }

    DeviceListPtr devices{cdio_get_devices(DRIVER_DEVICE)};
    if (!devices) {
        throw std::runtime_error{"未检测到可用的光驱设备"};
    }

    std::string chosen{};
    for (char** cursor{devices.get()}; *cursor != nullptr; ++cursor) {
        if (chosen.empty()) {
            chosen = *cursor;
        }
        CdIoPtr probe{cdio_open(*cursor, DRIVER_UNKNOWN)};
        if (probe) {
            track_t first{cdio_get_first_track_num(probe.get())};
            if (first != CDIO_INVALID_TRACK) {
                chosen = *cursor;
                break;
            }
        }
    }

    if (chosen.empty()) {
        throw std::runtime_error{"未检测到可用的光驱设备"};
    }
    return chosen;
}

CdIo_t* getOrOpenDriveLocked(const std::string& drivePath)
{
    auto it{g_openDrives.find(drivePath)};
    if (it != g_openDrives.end() && it->second) {
        return it->second.get();
    }

    CdIoPtr handle{cdio_open(drivePath.c_str(), DRIVER_UNKNOWN)};
    if (!handle) {
        throw std::runtime_error{"无法打开光驱: " + drivePath};
    }

    CdIo_t* rawPtr{handle.get()};
    g_openDrives.insert_or_assign(drivePath, std::move(handle));
    return rawPtr;
}

void closeDriveLocked(const std::string& drivePath)
{
    if (drivePath.empty()) {
        g_openDrives.clear();
        return;
    }

    g_openDrives.erase(drivePath);
}

} // namespace

std::vector<CdDriveInfo> listDrives()
{
    std::lock_guard<std::mutex> lock{g_driveMutex};
    std::vector<CdDriveInfo> result{};

    DeviceListPtr devices{cdio_get_devices(DRIVER_DEVICE)};
    if (!devices) {
        return result;
    }

    for (char** cursor{devices.get()}; *cursor != nullptr; ++cursor) {
        CdDriveInfo info{};
        info.path = *cursor;

        CdIoPtr handle{cdio_open(*cursor, DRIVER_UNKNOWN)};
        if (handle) {
            cdio_hwinfo_t hw{};
            if (cdio_get_hwinfo(handle.get(), &hw)) {
                info.vendor = trimString(hw.psz_vendor);
                info.model = trimString(hw.psz_model);
            }
            track_t first{cdio_get_first_track_num(handle.get())};
            info.hasDisc = (first != CDIO_INVALID_TRACK);
        }

        result.push_back(std::move(info));
    }

    return result;
}

CdDriveState checkDriveState(const std::string& requestedDrive)
{
    std::lock_guard<std::mutex> lock{g_driveMutex};
    CdDriveState state{};

    std::string drivePath{};
    try {
        drivePath = resolveDrivePath(requestedDrive);
    } catch (const std::exception&) {
        state.hasDrive = false;
        state.hasDisc = false;
        return state;
    }

    state.drivePath = drivePath;
    state.hasDrive = true;

    auto it{g_openDrives.find(drivePath)};
    if (it != g_openDrives.end() && it->second) {
        int changed{cdio_get_media_changed(it->second.get())};
        if (changed == 0) {
            state.hasDisc = true;
            state.mediaChanged = false;
            return state;
        }
        // Media changed or error: close stale handle and re-probe
        state.mediaChanged = true;
        closeDriveLocked(drivePath);
    }

    CdIoPtr probe{cdio_open(drivePath.c_str(), DRIVER_UNKNOWN)};
    if (!probe) {
        state.hasDisc = false;
        return state;
    }

    track_t first{cdio_get_first_track_num(probe.get())};
    state.hasDisc = (first != CDIO_INVALID_TRACK);
    return state;
}

CdToc readToc(const std::string& requestedDrive)
{
    std::lock_guard<std::mutex> lock{g_driveMutex};
    std::string drivePath{resolveDrivePath(requestedDrive)};

    // Reopen drive freshly so newly inserted discs are always detected cleanly
    closeDriveLocked(drivePath);
    CdIo_t* cdio{getOrOpenDriveLocked(drivePath)};

    track_t firstTrack{cdio_get_first_track_num(cdio)};
    track_t numTracks{cdio_get_num_tracks(cdio)};
    if (firstTrack == CDIO_INVALID_TRACK || numTracks == CDIO_INVALID_TRACK || numTracks == 0) {
        closeDriveLocked(drivePath);
        throw std::runtime_error{"光驱中未检测到音频光盘"};
    }

    track_t lastTrack{static_cast<track_t>(firstTrack + numTracks - 1)};
    lba_t leadoutLba{cdio_get_track_lba(cdio, CDIO_CDROM_LEADOUT_TRACK)};
    if (leadoutLba == CDIO_INVALID_LBA) {
        closeDriveLocked(drivePath);
        throw std::runtime_error{"读取光盘 Lead-out 信息失败"};
    }

    CdToc toc{};
    toc.drivePath = drivePath;
    toc.firstTrack = static_cast<uint32_t>(firstTrack);
    toc.lastTrack = static_cast<uint32_t>(lastTrack);
    toc.leadoutLba = static_cast<int32_t>(leadoutLba);

    cdtext_t* cdtext{cdio_get_cdtext(cdio)};
    if (cdtext != nullptr) {
        toc.discTitle = trimString(cdtext_get_const(cdtext, CDTEXT_FIELD_TITLE, 0));
        toc.discPerformer = trimString(cdtext_get_const(cdtext, CDTEXT_FIELD_PERFORMER, 0));
    }

    uint32_t audioLastTrack{0U};
    for (track_t track{firstTrack}; track <= lastTrack; ++track) {
        track_format_t format{cdio_get_track_format(cdio, track)};
        if (format != TRACK_FORMAT_AUDIO) {
            if (audioLastTrack > 0U) {
                lba_t dataTrackLba{cdio_get_track_lba(cdio, track)};
                if (dataTrackLba != CDIO_INVALID_LBA &&
                    dataTrackLba > ENHANCED_CD_SESSION_GAP_SECTORS) {
                    toc.leadoutLba =
                        static_cast<int32_t>(dataTrackLba - ENHANCED_CD_SESSION_GAP_SECTORS);
                }
                toc.lastTrack = audioLastTrack;
            }
            break;
        }

        lsn_t startLsn{cdio_get_track_lsn(cdio, track)};
        lsn_t endLsn{cdio_get_track_last_lsn(cdio, track)};
        lba_t startLba{cdio_get_track_lba(cdio, track)};
        if (startLsn == CDIO_INVALID_LSN || endLsn == CDIO_INVALID_LSN ||
            startLba == CDIO_INVALID_LBA) {
            continue;
        }

        int32_t sectorCount{static_cast<int32_t>(endLsn - startLsn + 1)};
        if (sectorCount <= 0) {
            continue;
        }

        CdTrackToc trackInfo{};
        trackInfo.trackNumber = static_cast<uint32_t>(track);
        trackInfo.startLsn = static_cast<int32_t>(startLsn);
        trackInfo.endLsn = static_cast<int32_t>(endLsn);
        trackInfo.startLba = static_cast<int32_t>(startLba);
        trackInfo.sectors = static_cast<uint32_t>(sectorCount);
        trackInfo.duration = static_cast<double>(sectorCount) / CD_SECTORS_PER_SECOND;

        if (cdtext != nullptr) {
            trackInfo.title = trimString(cdtext_get_const(cdtext, CDTEXT_FIELD_TITLE, track));
            trackInfo.performer =
                trimString(cdtext_get_const(cdtext, CDTEXT_FIELD_PERFORMER, track));
        }

        toc.tracks.push_back(std::move(trackInfo));
        audioLastTrack = static_cast<uint32_t>(track);
    }

    if (toc.tracks.empty()) {
        closeDriveLocked(drivePath);
        throw std::runtime_error{"当前光盘不包含音频音轨"};
    }

    return toc;
}

std::vector<uint8_t> readAudioSectors(
    const std::string& drivePath,
    int32_t startLsn,
    int32_t sectorCount
)
{
    if (sectorCount <= 0 || sectorCount > MAX_BATCH_SECTORS) {
        throw std::runtime_error{"非法的扇区读取数量"};
    }

    std::lock_guard<std::mutex> lock{g_driveMutex};
    CdIo_t* cdio{getOrOpenDriveLocked(drivePath)};

    std::vector<uint8_t> buffer{};
    buffer.resize(static_cast<size_t>(sectorCount) * CD_BYTES_PER_SECTOR);
    driver_return_code_t status{cdio_read_audio_sectors(
        cdio,
        buffer.data(),
        static_cast<lsn_t>(startLsn),
        static_cast<uint32_t>(sectorCount)
    )};

    if (status != DRIVER_OP_SUCCESS) {
        closeDriveLocked(drivePath);
        throw std::runtime_error{"读取光盘 PCM 扇区失败 (LSN=" + std::to_string(startLsn) + ")"};
    }

    return buffer;
}

void closeDrive(const std::string& drivePath)
{
    std::lock_guard<std::mutex> lock{g_driveMutex};
    closeDriveLocked(drivePath);
}

void ejectDrive(const std::string& requestedDrive)
{
    std::lock_guard<std::mutex> lock{g_driveMutex};
    std::string drivePath{resolveDrivePath(requestedDrive)};
    closeDriveLocked(drivePath);

    std::string mutablePath{drivePath};
    driver_return_code_t status{cdio_eject_media_drive(mutablePath.data())};
    if (status != DRIVER_OP_SUCCESS) {
        throw std::runtime_error{"弹出光驱失败: " + drivePath};
    }
}

} // namespace cdio_addon
