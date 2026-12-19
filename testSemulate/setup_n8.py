import argparse
import datetime
import json
import random
import sys
import time

LIBRARIES = [
    ("colorama", "0.4.6"),
    ("requests", "2.32.3"),
    ("selenium", "4.27.1"),
    ("webdriver-manager", "4.0.2"),
    ("fake-useragent", "1.5.1"),
    ("beautifulsoup4", "4.12.3"),
    ("lxml", "5.3.0"),
    ("pyfiglet", "1.0.2"),
    ("rich", "13.9.4"),
    ("cryptography", "44.0.0"),
    ("psutil", "6.1.0"),
    ("undetected-chromedriver", "3.5.5"),
    ("pillow", "11.0.0"),
]

ACTIONS = [
    "LOGIN AND WAIT FOR ACTIONS",
    "SPAM  [ALL NOTSPAM]",
    "CHECK ACCOUNTS : RESULT >> [Tools\\Result]",
    "RANDOM ACTIONS",
    "INBOX [Mark as Read ALL + ARCHIVE]",
    'ADD CONTACTS "Requiers file contacts.csv"',
    "SPAM  [DELETE ALL]",
    "INBOX [DELETE ALL]",
    "INBOX [OPEN + Mark as Important + ADD STAR]",
    "INBOX [OPEN + Mark as Important]",
    "SPAM AND INBOX  [DELETE ALL PAGE by PAGE]",
    "INBOX [OPEN + SHOW IMAGES]",
    "SPAM [ALL NOTSPAM] >> INBOX [OPEN + REPLY]",
    "SPAM [ALL NOTSPAM] >> INBOX [OPEN + ADD TO CONTACT]",
    'CATEGORIES => PROMOTIONS [Select All + NOT PROMOTIONS] By search "Must Create file search.txt"',
    'Add Filters "Requiers file Filters.xml"',
    "**** OpenAccount ****",
    "SPAM [OPEN + ADD STAR + Mark as Important + NOTSPAM]",
    "SPAM [OPEN + ADD STAR + Mark as Important + Show Image + Click + Reply + NOTSPAM]",
    "[ SHOW 100 PER PAGE + SHOW SPAM + DESABLE SOCIAL & PROMOTION ]",
    "INBOX [PROMOTION + OPEN + REPORT SPAM]",
    "DELETE CONTACTS",
    'INBOX [OPEN + MARK AS IMPORTANT + CLICK + REPLY] "Must Create file _REPLY_MSG.txt"',
    "DELETE FILTER",
    'SPAM [ALL NOTSPAM] by search "Must Create file search.txt"',
    "INBOX [OPEN + send mails]",
    "CHANGE Language",
    "INBOX [OPEN + MARK AS IMPORTANT + REPLY + next MSG]",
    "CHANGE PASSWORD [with link] : RESULT >> [Tools->Result->_MAILS_pass_changed.txt]",
    "notifications",
    "Change Recovery Mail [with link], add new_recovery_mail:[email] in the end of line _MAILS.",
    "INBOX [OPEN + youtube subscribe] V2",
    "signed out from devices",
    "disable_forwarding",
    'SPAM [ALL NOTSPAM] >> INBOX [OPEN + ARCHIVE] "Must Create file search.txt"',
    'INBOX [OPEN + SHOW IMAGES] by search "Must Create file search.txt"',
    "Delete Profiles",
    "[DESABLE_SOCIAL_PROMOTION_UPDATES_FORUMS + Inbox type default]",
    "SPAM [ALL NOTSPAM] >> INBOX [OPEN + Show Image + CLICK + next MSG]",
    "INBOX [OPEN + ADD STAR + MARK AS IMPORTANT + REPLY + next MSG]",
    "SPAM [OPEN + SHOW IMAGES + CLICK LINK + NOTSPAM]",
    'Add Alert Newsletters "Must Create file newsletters.txt"',
    "INBOX [Mark as Read ALL]",
    "INBOX  [DELETE ALL PAGE by PAGE]",
    "INBOX [OPEN + send mails randomly]",
    "INBOX [OPEN + Mark as Important + ADD STAR + Click]",
    'SPAM [ALL NOTSPAM] >> INBOX [Select All + MARK AS READ + MARK AS IMPORTANT + ADD STAR + ARCHIVE] By search "Must Create file search.txt"',
    'INBOX [OPEN + ADD CONTACT + MARK AS IMPORTANT+ ADD STAR] by search "Must Create file search.txt"',
    "COUNT [INBOX & SPAM]",
    "CHECK ACTIVITY",
    "DELETE ALTERNATIVE EMAIL",
    'SPAM [OPEN + ADD STAR + Mark as Important + NOT SPAM] "Must Create file search.txt"',
    "SPAM [OPEN + ADD STAR + Mark as Important + NOT SPAM] >> INBOX [OPEN + REPLY + ARCHIVE]",
    "INBOX [OPEN + ADD CONTACT]",
    'INBOX [bySearch][DELETE ALL]"Must Create file search.txt"',
    "INBOX [ UPLOAD FILES IN GOOGLE DRIVE ]",
    'SPAM [OPEN + NOT SPAM] by search "Must Create file search.txt"',
    "INBOX [OPEN + Mark as Important + CLICK LINK]",
    "SPAM [ALL NOTSPAM] >> INBOX [OPEN + MARK AS IMPORTANT + ADD STAR]",
    "SPAM [ALL NOTSPAM] >> INBOX [OPEN + MARK AS IMPORTANT + ADD STAR + CLICK]",
    "SPAM [ALL NOTSPAM] >> INBOX [OPEN + MARK AS IMPORTANT + ADD STAR + CLICK + REPLY + ARCHIVE]",
    "SPAM [ALL NOTSPAM] >> INBOX [OPEN + MARK AS IMPORTANT + ADD STAR + ADD TO CONTACT + REPLY + ARCHIVE]",
    "SPAM [SELECT ALL + MARK AS IMPORTANT + ADD STAR + NOTSPAM]",
    "SPAM [OPEN + MARK AS IMPORTANT + ADD STAR + NOTSPAM] >> INBOX [OPEN + CLICK LINK + ARCHIVE]",
    "SPAM [OPEN + MARK AS IMPORTANT + ADD STAR + REPLY + NOTSPAM]",
    "SPAM [OPEN + MARK AS IMPORTANT + ADD STAR + ADD TO CONTACT + NOT SPAM]",
    'SPAM [ALL NOTSPAM] >> INBOX [OPEN + MARK AS IMPORTANT + REPLY + NEXT MSG] By search "Must Create file search.txt"',
    'INBOX [OPEN + MARK AS IMPORTANT + CLICK ] by search "Must Create file search.txt"',
    'SIGN UP WITH GOOGLE ACCOUNT "MUST CREATE FILE links.txt"',
    'SIGN UP WITH GOOGLE ACCOUNT [loop] "MUST CREATE FILE links.txt"',
    "CHANGE PROFILE PHOTO",
    'DISABLE POPUP FROM BROWSER "MUST SET _CONFIG file to 0:1 (run one by one) "',
    "RANDOM ACTIONS V4",
    'SPAM [ALL NOTSPAM] >> INBOX [OPEN + MARK AS IMPORTANT + ADD STAR] by search "Must Create file search.txt"',
    "Change Recovery phone",
    "INBOX [OPEN + switch advanced toolbar]",
    "ALBUMS [CREATE ALBUM AND UPLOAD PHOTOS]",
    "STORAGE MANAGER",
    "REMOVE PHONE NUMBER V1",
    "OLDEST MESSAGE RECEIVED",
    'SPAM [ALL NOTSPAM] >> INBOX [OPEN + MARK AS IMPORTANT + ADD STAR + CLICK + REPLY + NEXT MSG] by search "Must Create file search.txt"',
    "CHECK SPF",
    "INBOX [OPEN + Show Image + CLICK LINK + next MSG]",
    "CHAT WITH GEMINI",
    'SPAM [ALL NOTSPAM] >> INBOX [OPEN + ADD STAR + CLICK] by search "Must Create file search.txt"',
    "DELETE ALERTS",
    'SEARCH FOR "Acount restored" in https://myaccount.google.com/notifications',
    "Disable authentificator",
    "Active Authenticator",
    "Disable backup code",
    "CREATE YOUR BLOG",
    "SPAM [SELECT ALL + MARK AS READ + MARK AS IMPORTANT + ADD STAR + NOTSPAM]",
    '[ google map ] By search "Must Create file map_search.txt"',
    'INBOX [OPEN + MARK AS IMPORTANT + ADD STAR + REPLY + next MSG] "Must Create file search.txt"',
    "CREATE CLASSROOM",
    'GOOGLE TRAVEL by search "Must Create file search.txt"',
    'GOOGLE SHOPPING by search "Must Create file search.txt"',
    'CREATE GOOGLE KEEP NOTE "Must Create file search.txt"',
    "Regenerate Authenticator",
    "[ google art and culture ]",
    "[ google translate ]",
    "SPAM [ALL NOTSPAM] >> INBOX [OPEN + MARK AS IMPORTANT + ADD STAR + CLICK + REPLY + NEXT MSG]",
    "[ google wallet ]",
    "[ restore account ]",
    "UNBLOCK selected adress",
    "RANDOM ACTIONS opm43",
    "[ getting pro accounts ]",
]

SAMPLE_ENDPOINTS = [
    "23.105.5.132:28342",
    "23.105.5.1312:2984",
    "23.105.5.1322:2842",
    "23.105.5.1323:2942",
]


def check_libraries(total_seconds: float) -> None:
    print("[*] Checking Python runtime and required libraries...")
    delay = total_seconds / len(LIBRARIES)
    for pkg, version in LIBRARIES:
        time.sleep(delay)
        print(f"[OK] {pkg}=={version}")
    print("[*] All dependencies verified.\n")


def print_menu() -> None:
    lines = [
        "**** Tools v2.94.01 ****",
        "________________________ ACTIONS ________________________",
    ]
    for idx, label in enumerate(ACTIONS, start=1):
        lines.append(f"[{idx}]  {label}")
    lines.append("_________________________________________________________")
    # Print the full menu in one shot
    sys.stdout.write("\n".join(lines) + "\n\n")
    sys.stdout.flush()


def prompt_int(prompt: str, min_val: int, max_val: int) -> int:
    while True:
        raw = input(prompt).strip()
        try:
            value = int(raw)
            if min_val <= value <= max_val:
                return value
        except ValueError:
            pass
        print(f"[!] Enter a number between {min_val} and {max_val}.")


def validate_action(action_number: int, action_name: str) -> dict:
    if not 1 <= action_number <= len(ACTIONS):
        return {
            "valid": False,
            "matches": False,
            "error": f"actionNumber must be between 1 and {len(ACTIONS)}",
        }

    expected_name = ACTIONS[action_number - 1]
    normalize = lambda value: " ".join(value.split()).casefold()
    return {
        "valid": True,
        "actionNumber": action_number,
        "actionName": expected_name,
        "matches": normalize(action_name) == normalize(expected_name),
    }


def run_simulation(check_seconds: float, step_delay: float) -> None:
    check_libraries(check_seconds)
    print_menu()

    action_num = prompt_int(">> Choose An Action Number : ", 1, len(ACTIONS))
    time.sleep(8)
    loops = prompt_int(">>> Please ENTER Number of Loops in _MAILS file : ", 1, 99999)

    print()
    timestamp = datetime.datetime.now().strftime("%m/%d/%Y %H:%M:%S")
    for i in range(loops):
        endpoint = (
            SAMPLE_ENDPOINTS[i]
            if i < len(SAMPLE_ENDPOINTS)
            else f"{random.randint(10, 223)}.{random.randint(0, 255)}.{random.randint(0, 255)}.{random.randint(1, 254)}:{random.randint(1000, 65000)}"
        )
        print(f"{timestamp}>> Launch Mail<1>{{fake@g.com}}{{{endpoint}}}")
        if step_delay > 0 and i < loops - 1:
            time.sleep(step_delay)

    print(f"\n[*] Action [{action_num}] finished. All {loops} loops completed. Exiting.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Simulate SETUP_N8.pyc output.")
    parser.add_argument(
        "--check-seconds",
        type=float,
        default=30.0,
        help="Total duration for fake library checks (default: 30.0)",
    )
    parser.add_argument(
        "--fast",
        action="store_true",
        help="Run library checks in ~1.3s for quick testing",
    )
    parser.add_argument(
        "--step-delay",
        type=float,
        default=0.05,
        help="Delay in seconds between simulated loop lines (default: 0.05)",
    )
    parser.add_argument(
        "--validate-action",
        action="store_true",
        help="Compare an action number and name against the action menu without simulating it.",
    )
    parser.add_argument("--action-number", type=int)
    parser.add_argument("--action-name")
    args = parser.parse_args()
    if args.validate_action:
        if args.action_number is None or args.action_name is None:
            parser.error("--validate-action requires --action-number and --action-name")
        print(json.dumps(validate_action(args.action_number, args.action_name)))
        return

    check_seconds = 1.3 if args.fast else args.check_seconds
    run_simulation(check_seconds=check_seconds, step_delay=args.step_delay)


    try:
        input("Press any key to continue...")
    except EOFError:
        pass
if __name__ == "__main__":
    main()