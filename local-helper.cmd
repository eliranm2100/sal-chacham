cd /d "%~dp0"
rem במחשב הביתי רק סופר פארם (חוסם שרתים). שאר הרשתות נשאבות במכונה של Oracle בירושלים
set LOCAL_CHAINS=superpharm
set LOCAL_FILE=local-superpharm
set SKIP_IMAGES=1
node --no-warnings local-helper.mjs > data\local-helper.log 2>&1
