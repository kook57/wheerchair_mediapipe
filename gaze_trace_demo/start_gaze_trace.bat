@echo off
setlocal
python -u "%~dp0preview.py" %*
exit /b %errorlevel%
