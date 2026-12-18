#include <napi.h>

#include <cstdint>
#include <string>
#include <vector>

#include "cd_reader.h"

namespace {

using cdio_addon::CdDriveInfo;
using cdio_addon::CdDriveState;
using cdio_addon::CdToc;

class ListDrivesWorker : public Napi::AsyncWorker {
public:
    explicit ListDrivesWorker(Napi::Env env)
        : Napi::AsyncWorker{env}
        , m_deferred{Napi::Promise::Deferred::New(env)}
    {
    }

    Napi::Promise promise()
    {
        return m_deferred.Promise();
    }

    void Execute() override
    {
        try {
            m_drives = cdio_addon::listDrives();
        } catch (const std::exception& error) {
            SetError(error.what());
        }
    }

    void OnOK() override
    {
        Napi::Env env{Env()};
        Napi::Array result{Napi::Array::New(env, m_drives.size())};
        for (size_t i{0U}; i < m_drives.size(); ++i) {
            Napi::Object item{Napi::Object::New(env)};
            item.Set("path", m_drives[i].path);
            item.Set("vendor", m_drives[i].vendor);
            item.Set("model", m_drives[i].model);
            item.Set("hasDisc", m_drives[i].hasDisc);
            result.Set(static_cast<uint32_t>(i), item);
        }
        m_deferred.Resolve(result);
    }

    void OnError(const Napi::Error& error) override
    {
        m_deferred.Reject(error.Value());
    }

private:
    Napi::Promise::Deferred m_deferred;
    std::vector<CdDriveInfo> m_drives{};
};

class CheckDriveStateWorker : public Napi::AsyncWorker {
public:
    CheckDriveStateWorker(Napi::Env env, std::string drivePath)
        : Napi::AsyncWorker{env}
        , m_deferred{Napi::Promise::Deferred::New(env)}
        , m_drivePath{std::move(drivePath)}
    {
    }

    Napi::Promise promise()
    {
        return m_deferred.Promise();
    }

    void Execute() override
    {
        try {
            m_state = cdio_addon::checkDriveState(m_drivePath);
        } catch (const std::exception& error) {
            SetError(error.what());
        }
    }

    void OnOK() override
    {
        Napi::Env env{Env()};
        Napi::Object obj{Napi::Object::New(env)};
        obj.Set("drivePath", m_state.drivePath);
        obj.Set("hasDrive", m_state.hasDrive);
        obj.Set("hasDisc", m_state.hasDisc);
        obj.Set("mediaChanged", m_state.mediaChanged);
        m_deferred.Resolve(obj);
    }

    void OnError(const Napi::Error& error) override
    {
        m_deferred.Reject(error.Value());
    }

private:
    Napi::Promise::Deferred m_deferred;
    std::string m_drivePath{};
    CdDriveState m_state{};
};

class ReadTocWorker : public Napi::AsyncWorker {
public:
    ReadTocWorker(Napi::Env env, std::string drivePath)
        : Napi::AsyncWorker{env}
        , m_deferred{Napi::Promise::Deferred::New(env)}
        , m_drivePath{std::move(drivePath)}
    {
    }

    Napi::Promise promise()
    {
        return m_deferred.Promise();
    }

    void Execute() override
    {
        try {
            m_toc = cdio_addon::readToc(m_drivePath);
        } catch (const std::exception& error) {
            SetError(error.what());
        }
    }

    void OnOK() override
    {
        Napi::Env env{Env()};
        Napi::Object obj{Napi::Object::New(env)};
        obj.Set("drivePath", m_toc.drivePath);
        obj.Set("firstTrack", m_toc.firstTrack);
        obj.Set("lastTrack", m_toc.lastTrack);
        obj.Set("leadoutLba", m_toc.leadoutLba);
        obj.Set("discTitle", m_toc.discTitle);
        obj.Set("discPerformer", m_toc.discPerformer);

        Napi::Array tracks{Napi::Array::New(env, m_toc.tracks.size())};
        for (size_t i{0U}; i < m_toc.tracks.size(); ++i) {
            const auto& track{m_toc.tracks[i]};
            Napi::Object trackObj{Napi::Object::New(env)};
            trackObj.Set("trackNumber", track.trackNumber);
            trackObj.Set("startLsn", track.startLsn);
            trackObj.Set("endLsn", track.endLsn);
            trackObj.Set("startLba", track.startLba);
            trackObj.Set("sectors", track.sectors);
            trackObj.Set("duration", track.duration);
            trackObj.Set("title", track.title);
            trackObj.Set("performer", track.performer);
            tracks.Set(static_cast<uint32_t>(i), trackObj);
        }
        obj.Set("tracks", tracks);
        m_deferred.Resolve(obj);
    }

    void OnError(const Napi::Error& error) override
    {
        m_deferred.Reject(error.Value());
    }

private:
    Napi::Promise::Deferred m_deferred;
    std::string m_drivePath{};
    CdToc m_toc{};
};

class ReadAudioSectorsWorker : public Napi::AsyncWorker {
public:
    ReadAudioSectorsWorker(
        Napi::Env env,
        std::string drivePath,
        int32_t startLsn,
        int32_t sectorCount
    )
        : Napi::AsyncWorker{env}
        , m_deferred{Napi::Promise::Deferred::New(env)}
        , m_drivePath{std::move(drivePath)}
        , m_startLsn{startLsn}
        , m_sectorCount{sectorCount}
    {
    }

    Napi::Promise promise()
    {
        return m_deferred.Promise();
    }

    void Execute() override
    {
        try {
            m_pcm = cdio_addon::readAudioSectors(m_drivePath, m_startLsn, m_sectorCount);
        } catch (const std::exception& error) {
            SetError(error.what());
        }
    }

    void OnOK() override
    {
        Napi::Env env{Env()};
        auto buffer{Napi::Buffer<uint8_t>::Copy(env, m_pcm.data(), m_pcm.size())};
        m_deferred.Resolve(buffer);
    }

    void OnError(const Napi::Error& error) override
    {
        m_deferred.Reject(error.Value());
    }

private:
    Napi::Promise::Deferred m_deferred;
    std::string m_drivePath{};
    int32_t m_startLsn{0};
    int32_t m_sectorCount{0};
    std::vector<uint8_t> m_pcm{};
};

class EjectDriveWorker : public Napi::AsyncWorker {
public:
    EjectDriveWorker(Napi::Env env, std::string drivePath)
        : Napi::AsyncWorker{env}
        , m_deferred{Napi::Promise::Deferred::New(env)}
        , m_drivePath{std::move(drivePath)}
    {
    }

    Napi::Promise promise()
    {
        return m_deferred.Promise();
    }

    void Execute() override
    {
        try {
            cdio_addon::ejectDrive(m_drivePath);
        } catch (const std::exception& error) {
            SetError(error.what());
        }
    }

    void OnOK() override
    {
        m_deferred.Resolve(Env().Undefined());
    }

    void OnError(const Napi::Error& error) override
    {
        m_deferred.Reject(error.Value());
    }

private:
    Napi::Promise::Deferred m_deferred;
    std::string m_drivePath{};
};

class CloseDriveWorker : public Napi::AsyncWorker {
public:
    CloseDriveWorker(Napi::Env env, std::string drivePath)
        : Napi::AsyncWorker{env}
        , m_deferred{Napi::Promise::Deferred::New(env)}
        , m_drivePath{std::move(drivePath)}
    {
    }

    Napi::Promise promise()
    {
        return m_deferred.Promise();
    }

    void Execute() override
    {
        try {
            cdio_addon::closeDrive(m_drivePath);
        } catch (const std::exception& error) {
            SetError(error.what());
        }
    }

    void OnOK() override
    {
        m_deferred.Resolve(Env().Undefined());
    }

    void OnError(const Napi::Error& error) override
    {
        m_deferred.Reject(error.Value());
    }

private:
    Napi::Promise::Deferred m_deferred;
    std::string m_drivePath{};
};

Napi::Value listDrivesWrapped(const Napi::CallbackInfo& info)
{
    auto* worker{new ListDrivesWorker{info.Env()}};
    auto resultPromise{worker->promise()};
    worker->Queue();
    return resultPromise;
}

Napi::Value checkDriveStateWrapped(const Napi::CallbackInfo& info)
{
    std::string drivePath{};
    if (info.Length() >= 1 && info[0].IsString()) {
        drivePath = info[0].As<Napi::String>().Utf8Value();
    }
    auto* worker{new CheckDriveStateWorker{info.Env(), std::move(drivePath)}};
    auto resultPromise{worker->promise()};
    worker->Queue();
    return resultPromise;
}

Napi::Value readTocWrapped(const Napi::CallbackInfo& info)
{
    std::string drivePath{};
    if (info.Length() >= 1 && info[0].IsString()) {
        drivePath = info[0].As<Napi::String>().Utf8Value();
    }
    auto* worker{new ReadTocWorker{info.Env(), std::move(drivePath)}};
    auto resultPromise{worker->promise()};
    worker->Queue();
    return resultPromise;
}

Napi::Value readAudioSectorsWrapped(const Napi::CallbackInfo& info)
{
    Napi::Env env{info.Env()};
    if (info.Length() < 3 || !info[0].IsString() || !info[1].IsNumber() || !info[2].IsNumber()) {
        Napi::TypeError::New(
            env,
            "Expected (drivePath: string, startLsn: number, sectorCount: number)"
        )
            .ThrowAsJavaScriptException();
        return env.Null();
    }

    std::string drivePath{info[0].As<Napi::String>().Utf8Value()};
    int32_t startLsn{info[1].As<Napi::Number>().Int32Value()};
    int32_t sectorCount{info[2].As<Napi::Number>().Int32Value()};

    auto* worker{new ReadAudioSectorsWorker{env, std::move(drivePath), startLsn, sectorCount}};
    auto resultPromise{worker->promise()};
    worker->Queue();
    return resultPromise;
}

Napi::Value ejectDriveWrapped(const Napi::CallbackInfo& info)
{
    std::string drivePath{};
    if (info.Length() >= 1 && info[0].IsString()) {
        drivePath = info[0].As<Napi::String>().Utf8Value();
    }
    auto* worker{new EjectDriveWorker{info.Env(), std::move(drivePath)}};
    auto resultPromise{worker->promise()};
    worker->Queue();
    return resultPromise;
}

Napi::Value closeDriveWrapped(const Napi::CallbackInfo& info)
{
    std::string drivePath{};
    if (info.Length() >= 1 && info[0].IsString()) {
        drivePath = info[0].As<Napi::String>().Utf8Value();
    }
    auto* worker{new CloseDriveWorker{info.Env(), std::move(drivePath)}};
    auto resultPromise{worker->promise()};
    worker->Queue();
    return resultPromise;
}

Napi::Object initAddon(Napi::Env env, Napi::Object exports)
{
    exports.Set("listDrives", Napi::Function::New(env, listDrivesWrapped));
    exports.Set("checkDriveState", Napi::Function::New(env, checkDriveStateWrapped));
    exports.Set("readToc", Napi::Function::New(env, readTocWrapped));
    exports.Set("readAudioSectors", Napi::Function::New(env, readAudioSectorsWrapped));
    exports.Set("ejectDrive", Napi::Function::New(env, ejectDriveWrapped));
    exports.Set("closeDrive", Napi::Function::New(env, closeDriveWrapped));
    return exports;
}

} // namespace

NODE_API_MODULE(cdio_addon, initAddon)
