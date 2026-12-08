# FFmpeg 源码与构建信息

本仓库分发的 `apps/desktop/resources/ffmpeg/ffmpeg.exe` 是 **GPL-3.0** 构建（构建参数含
`--enable-gpl --enable-version3`）。为满足 GPL 的对应源码要求，随发布提供以下信息。

> 打包状态：本仓库分发的 `resources/ffmpeg/ffmpeg.exe` 即 n9.1 构建（已替换，2026-12-09），
> 对应下文 `n9.1-15-gf808c539ae-20261208`。注意：解码 ByteVC2（H.266/VVC）片源仍需先经 app 侧
> AES-128-CTR 解密、剥离 CENC 信令、重建标准 `vvcC` 后再交该 ffmpeg；仅靠本 ffmpeg 不能直接解加密件。

## 候选/新版构建（n9.1-15-gf808c539ae-20261208）

- 上游项目：FFmpeg
- 版本：`n9.1-15-gf808c539ae-20261208`
- 提交：`f808c539ae`
- 构建来源：BtbN/FFmpeg-Builds（tag `latest`，2026-12-08）
- 构建二进制包 URL：<https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-n9.1-latest-win64-gpl-9.1.zip>
- 构建包字节数：204,979,556
- 构建包 SHA-256：`536D63788077BD183B0D9C1E1D37A08FA8133068735B99F3A96C2E6525686B8E`
- 源码归档 URL：<https://github.com/FFmpeg/FFmpeg/archive/f808c539ae.tar.gz>
- 本地源码归档：`release/third_party/ffmpeg/ffmpeg-n9.1-gf808c539ae-source.tar.gz`
- 源码归档字节数：18,027,906
- 源码归档 SHA-256：`EACECBA5871E596F7001F8681073F9CAFC1621B642F8028E57CCFE2259329E4F`
- 构建链：gcc 16.2.0 (crosstool-NG 1.29.0.36_fbb6372)
- 库版本：libavutil 61.19.100 / libavcodec 63.24.100 / libavformat 63.16.100 /
  libavdevice 63.5.100 / libavfilter 12.8.100 / libswscale 10.5.100 / libswresample 7.6.100
- 解码器：含 native `vvc`（VVC / H.266）与 `vvc_qsv`（Intel QSV）。

## 构建参数（`ffmpeg -version` 原样摘录）

```text
--prefix=/ffbuild/prefix --pkg-config-flags=--static --pkg-config=pkg-config --cross-prefix=x86_64-w64-mingw32- --arch=x86_64 --target-os=mingw32 --enable-gpl --enable-version3 --disable-debug --disable-w32threads --enable-pthreads --enable-iconv --enable-zlib --enable-libxml2 --enable-libvmaf --disable-libxcb --disable-xlib --enable-fontconfig --enable-libharfbuzz --enable-libfreetype --enable-libfribidi --enable-lcms2 --enable-vulkan --enable-libdav1d --enable-libvorbis --enable-librav1e --enable-librsvg --disable-libpulse --enable-gmp --enable-lzma --enable-liblcevc-dec --enable-opencl --enable-amf --enable-libaom --enable-avisynth --enable-chromaprint --enable-libdavs2 --enable-libdvdread --enable-libdvdnav --disable-libfdk-aac --enable-ffnvcodec --enable-cuda-llvm --enable-frei0r --enable-libgme --enable-libkvazaar --enable-libaribb24 --enable-libaribcaption --enable-libass --enable-libbluray --enable-libcurl --enable-libjxl --enable-libmp3lame --enable-libopus --enable-libplacebo --enable-librist --enable-libssh --enable-libtheora --enable-libvpx --enable-libwebp --enable-libzmq --enable-lv2 --enable-libvpl --enable-openal --enable-liboapv --enable-libopencore-amrnb --enable-libopencore-amrwb --enable-libopenh264 --enable-libopenjpeg --enable-libopenmpt --enable-librubberband --enable-schannel --enable-sdl2 --enable-libsnappy --enable-libsoxr --enable-libsrt --enable-libsvtav1 --enable-libtwolame --enable-libuavs3d --disable-libdrm --enable-vaapi --enable-vapoursynth --enable-libvidstab --enable-libvvenc --disable-whisper --enable-libx264 --enable-libx265 --enable-libxavs2 --enable-libxvid --enable-libzimg --disable-libzvbi --extra-cflags=-DLIBTWOLAME_STATIC --extra-cxxflags= --extra-libs=-lgomp --extra-ldflags=-pthread --extra-ldexeflags= --cc=x86_64-w64-mingw32-gcc --cxx=x86_64-w64-mingw32-g++ --ar=x86_64-w64-mingw32-gcc-ar --ranlib=x86_64-w64-mingw32-gcc-ranlib --nm=x86_64-w64-mingw32-gcc-nm --extra-version=20261208
```

## 第三方库

该构建链接了 `libx264`、`libx265`、`libvpx`、`libaom`、`libass`、`libfreetype`、
`libmp3lame`、`libopus`、`libvorbis`、`libtheora`、`libwebp`、`libopenjpeg`、`libdav1d`、
`libsvtav1`、`librav1e`、`libvvenc` 等库。这些库的许可证与源码由各自上游项目提供；
FFmpeg 源码归档保留了构建系统与版本配置，用于定位对应版本。

## 旧版归档（替换前分发二进制对应）

- 版本：`N-92722-gf22fcd4483`（gcc 8.2.1, 20181201）
- 提交：`f22fcd4483`
- 源码归档：`release/third_party/ffmpeg/ffmpeg-N-92722-gf22fcd4483-source.tar.gz`
- 归档 SHA-256：`4F8E7A78028CCFB7E5F4DBB7A9C9DCA34B560985B52117E8A4A0AE400977CDE5`

## 书面 offer

自本版本发布之日起 3 年内，如上述 GitHub 归档不可访问，可通过项目仓库
<https://github.com/wwww6666-dddd/HorunDrama/issues> 或 `hoppetthappy@gmail.com`
联系分发者，获取与本二进制对应的 FFmpeg 及构建参数所链接库的完整源码副本。
