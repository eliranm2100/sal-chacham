@echo off
rem הרצה שעתית של העוזר הביתי (מופעל ע"י משימה מתוזמנת ב-Windows)
cd /d "%~dp0"
node --no-warnings local-helper.mjs > data\local-helper.log 2>&1
