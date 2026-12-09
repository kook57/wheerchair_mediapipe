# Python 依赖 / Python dependencies

支持 Python 3.10 及以上。Windows 上可在现有 `mul_pro` 环境中运行。在仓库根目录安装所需依赖。

Requires Python 3.10 or later. On Windows, you can use the existing `mul_pro` environment. Install dependencies from the repository root.

| 用途 / Use | 依赖文件 / Requirements file |
|---|---|
| Flask 网页与设备服务 / Flask web and device services | [requirements-web.txt](../deploy/requirements-web.txt) |
| 摄像头、MediaPipe 与 ONNX 手势 / Camera, MediaPipe, and ONNX gestures | [requirements-vision.txt](../deploy/requirements-vision.txt) |

```powershell
python -m pip install -r deploy/requirements-web.txt -r deploy/requirements-vision.txt pytest
```

上面的命令安装两组依赖及离线测试所用的 `pytest`。Java、MySQL 和 PlatformIO 的要求见[部署指南](../deploy/README.md)。

The command installs both sets and `pytest` for offline testing. See the [deployment guide](../deploy/README.md) for Java, MySQL, and PlatformIO requirements.

