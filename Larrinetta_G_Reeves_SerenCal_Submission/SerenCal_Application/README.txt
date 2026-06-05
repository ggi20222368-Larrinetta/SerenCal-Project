SerenCal — Calorie requirement calculator
=======================================

How to run locally (needed for AJAX / fetch to api/calculate.php)
------------------------------------------------------------------
1. Install PHP if you do not have it: https://windows.php.net/download/
2. Open a terminal in this folder (the folder that contains index.html).
3. Start the built-in server:

   php -S localhost:8080

4. In your browser, open: http://localhost:8080/

Opening index.html directly as a file (file://) usually blocks requests to the API.

Project structure
-----------------
index.html          — Page layout (HTML + Bootstrap)
assets/css/serencal.css — SerenCal styling
assets/js/app.js    — Validation and AJAX (fetch)
api/calculate.php   — Server validation and BMR / TDEE math (JSON API)

Submission reminder
--------------------
Include this folder with your report/PPT as required by your course. SerenCal does not send email by itself.
