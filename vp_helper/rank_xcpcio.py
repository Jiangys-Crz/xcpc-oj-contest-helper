"""Import an explicitly selected XCPCIO original contest event archive."""
from __future__ import annotations

from collections import defaultdict
from contextlib import nullcontext
from copy import deepcopy
import math
import re
import unicodedata
from urllib.parse import urlsplit

import requests

from .external_rank_http import read_public_json
from .models import Contest, Rules, Submission, TeamScore, VPError
from .originals import OriginalReplay, archive_submissions, board_metadata
from .parsing import timestamp
from .scoring import UNRESOLVED_VERDICTS, score_submissions


_PAGE_PATH = re.compile(r'/(?:icpc|ccpc|provincial-contest|camp)(?:/[A-Za-z0-9][A-Za-z0-9_-]*){2,}')
_TIME_TO_MILLISECONDS = {'second': 1000, 'millisecond': 1, 'microsecond': .001, 'nanosecond': .000001}
_STATUS = {
    'RJ': 'WRONG_ANSWER', 'INCORRECT': 'WRONG_ANSWER', 'REJECTED': 'WRONG_ANSWER',
    'NO': 'NO_OUTPUT', 'IL': 'IDLENESS_LIMIT_EXCEEDED',
    'RT': 'RUNTIME_ERROR', 'RTE': 'RUNTIME_ERROR', 'HACKED': 'CHALLENGED',
    'PRESENTATION_ERROR': 'IGNORED', 'PE': 'IGNORED',
    'SKIPPED': 'IGNORED',
}


def source(page: str) -> tuple[str, str]:
    parts = urlsplit(page)
    path = parts.path.removesuffix('/')
    if (parts.scheme != 'https' or parts.netloc.lower() != 'board.xcpcio.com'
            or parts.query or parts.fragment or not _PAGE_PATH.fullmatch(path)
            or any(char.isspace() for char in page)):
        raise VPError('请输入 board.xcpcio.com 的赛事页面链接。')
    return 'https://board.xcpcio.com' + path, 'https://board.xcpcio.com/data' + path


def _time(value) -> float:
    if isinstance(value, str):
        return timestamp(value)
    if type(value) not in (int, float) or not math.isfinite(value):
        raise ValueError('invalid original time')
    return value / 1000 if abs(value) >= 100_000_000_000 else value


def _problem_key(label: str) -> str:
    return unicodedata.normalize('NFKC', label).strip().lower()


def _problems(labels, native_labels):
    def indexed(values):
        by_key = {}
        for label in values:
            key = _problem_key(label)
            if not key or key in by_key:
                raise ValueError('ambiguous problem label')
            by_key[key] = label
        return by_key

    original = indexed(labels)
    native = indexed(native_labels)
    if original.keys() != native.keys():
        raise VPError('外榜题目列表、时长或罚时规则与当前 VP 不一致。')
    return {label: native[key] for key, label in original.items()}


def _roster(teams, config):
    normalized = {}
    declared = config.get('group') or {}
    for team_key, team in teams.items() if isinstance(teams, dict) else enumerate(teams):
        if not isinstance(team, dict) or not isinstance(team.get('group', []), list):
            raise ValueError('invalid team')
        ident = team.get('id', team.get('team_id', team_key))
        if type(ident) not in (str, int) or not str(ident).strip() or str(ident) in ('me', 'None'):
            raise ValueError('invalid team identity')
        flags = []
        for key in ('official', 'unofficial'):
            if key in team:
                if type(team[key]) not in (bool, int) or team[key] not in (0, 1):
                    raise ValueError('invalid team eligibility')
                flags.append(bool(team[key]) if key == 'official' else not team[key])
        groups = team.get('group', [])
        ranked_groups = [group == 'official' for group in groups if group in ('official', 'unofficial')]
        if not ranked_groups and team.get('official') == 0 and team.get('unofficial') == 0:
            # A jury account can explicitly opt out of both categories.
            continue
        flags.extend(ranked_groups)
        if not flags and isinstance(declared, dict) and any(group in declared for group in groups):
            # Some invitation/provincial boards give ranked teams their own category names.
            flags.append(True)
        if not flags or len(set(flags)) != 1:
            raise ValueError('ambiguous team eligibility')
        normalized[team_key] = {**team, 'team_id': ident, 'official': flags[0]}
    return normalized


def _runs(runs, metadata, native_by_label, unit, duration):
    if not isinstance(runs, (list, dict)):
        raise ValueError('missing event list')
    team_ids = {team['id'] for team in metadata['teams']}
    ids = metadata['problem_ids']
    by_label = {label: ident for ident, label in ids.items()}
    aliases = {_problem_key(label): by_label[native] for label, native in native_by_label.items()}
    for key, run in runs.items() if isinstance(runs, dict) else enumerate(runs):
        if not isinstance(run, dict):
            raise ValueError('invalid event')
        # The roster excludes organizer/judge accounts present in some exports.
        if str(run['team_id']) not in team_ids:
            continue
        ident = run.get('id', run.get('submission_id', key if isinstance(runs, dict) else f'xcpcio:{key}'))
        if type(ident) not in (str, int) or not str(ident).strip():
            raise ValueError('invalid submission identity')
        problem = str(run['problem_id'])
        if problem not in ids:
            problem = aliases.get(_problem_key(problem))
            if problem is None:
                raise ValueError('invalid submission problem')
        at = run['timestamp']
        if type(at) not in (int, float) or not math.isfinite(at):
            raise ValueError('invalid event time')
        at *= _TIME_TO_MILLISECONDS[unit]
        status = run['status'].strip().upper().replace(' ', '_')
        if run.get('is_ignore') is True:
            status = 'IGNORED'
        if at >= duration * 1000:
            # Some archives include practice submissions outside the contest window.
            continue
        yield {**run, 'submission_id': ident, 'problem_id': problem, 'timestamp': at,
               'status': _STATUS.get(status, status)}


def parse(config, teams, organizations, runs, contest: Contest | None, page: str) -> tuple[dict, list[Submission], list[TeamScore]]:
    """The public run list is the authoritative timeline, not a final-rank estimate."""
    page, data_url = source(page)
    contest = deepcopy(contest)
    try:
        if not isinstance(config, dict) or not isinstance(teams, (list, dict)) or not teams:
            raise ValueError('missing configuration or roster')
        duration = _time(config['end_time']) - _time(config['start_time'])
        penalty = config['penalty']
        if (not math.isfinite(duration) or duration <= 0 or int(duration) != duration
                or type(penalty) not in (int, float) or not math.isfinite(penalty)
                or penalty < 0 or penalty % 60):
            raise ValueError('unsupported original rules')
        problem_list = config.get('problems')
        if problem_list:
            labels = [p['label'] for p in problem_list]
            ids = [str(p.get('id', i)) for i, p in enumerate(problem_list)]
        else:
            labels = config['problem_id']
            ids = [str(i) for i in range(len(labels))]
        if (not isinstance(labels, list) or not labels
                or any(not isinstance(label, str) or not label.strip() for label in labels)
                or len(set(labels)) != len(labels) or len(set(ids)) != len(ids)
                or any(not ident or ident == 'None' for ident in ids)):
            raise ValueError('invalid problem identities')
        if contest is None:
            title = config.get('contest_name', '')
            contest = Contest('', '', page, title, title, dict.fromkeys(labels, ''),
                              Rules(int(duration), penalty_minutes=int(penalty / 60)))
        if (duration != contest.rules.duration or penalty / 60 != contest.rules.penalty_minutes
                or contest.rules.compile_penalty):
            raise VPError('外榜题目列表、时长或罚时规则与当前 VP 不一致。')
        native_by_label = _problems(labels, contest.problems)
        options = config.get('options', {})
        unit = options.get('submission_timestamp_unit', 'second')
        if unit not in _TIME_TO_MILLISECONDS:
            raise ValueError('unsupported timestamp unit')
        contest.rules.penalty_rounding = {
            'in_minutes': 'per_problem',
            'accumulate_in_seconds_and_finally_to_the_minute': 'total_seconds',
        }[options.get('calculation_of_penalty', 'in_minutes')]
        if organizations is None and isinstance(config.get('organizations'), list):
            organizations = config['organizations']
        metadata = board_metadata(config, _roster(teams, config), contest, data_url, organizations)
        metadata.update(source_format='xcpcio', page=page, compile_penalty=False,
                        penalty_rounding=contest.rules.penalty_rounding, problems=list(contest.problems),
                        problem_ids={ident: native_by_label[label] for ident, label in zip(ids, labels)})
        roster = metadata['teams']
        team_ids = [team['id'] for team in roster]
        if len(set(team_ids)) != len(roster) or not any(team['official'] for team in roster):
            raise ValueError('ambiguous or missing official participants')
        medals = metadata.get('medals')
        if medals is not None and (not isinstance(medals, dict) or any(
                type(medals.get(kind)) is not int or medals[kind] < 0 for kind in ('gold', 'silver', 'bronze'))):
            raise ValueError('invalid medal counts')
        events = archive_submissions(list(_runs(runs, metadata, native_by_label, unit, duration)), metadata, contest)
        if any(event.verdict in UNRESOLVED_VERDICTS for event in events):
            raise ValueError('unresolved original verdict')
        by_team = defaultdict(list)
        for event in events:
            by_team[event.team].append(event)
        final = []
        for team in roster:
            row = score_submissions(by_team[team['id']], metadata['problems'], contest.rules, duration,
                                    released=True, team_id=team['id'], name=team['name'])
            row.eligible = team['official']
            final.append(row)
        OriginalReplay(contest, roster, events, final, match_ids=True)
        return metadata, events, final
    except (KeyError, TypeError, ValueError, AttributeError, OverflowError):
        raise VPError('XCPCIO 外榜缺少有效的队伍、赛制或完整提交记录。') from None


def load(page: str, contest: Contest | None, *, web=None) -> tuple[dict, list[Submission], list[TeamScore]]:
    page, data_url = source(page)
    # Public reads use their own session; never send the judge account's credentials.
    with (nullcontext(web) if web is not None else requests.Session()) as public:
        config = read_public_json(public, data_url + '/config.json')
        teams = read_public_json(public, data_url + '/team.json')
        if not isinstance(config, dict) or not isinstance(teams, (list, dict)):
            raise VPError('XCPCIO 外榜配置或队伍列表格式无效。')
        values = teams.values() if isinstance(teams, dict) else teams
        organizations = config.get('organizations')
        if any(isinstance(team, dict) and 'organization' not in team and 'organization_id' in team for team in values):
            if isinstance(organizations, dict) and 'url' in organizations:
                link = organizations['url']
                if not isinstance(link, str) or not re.fullmatch(r'(?:\./)?[A-Za-z0-9][A-Za-z0-9_-]*\.json', link):
                    raise VPError('XCPCIO 外榜使用了不支持的学校数据地址。')
                organizations = read_public_json(public, data_url + '/' + link.removeprefix('./'))
        elif isinstance(organizations, dict) and 'url' in organizations:
            organizations = None
        runs = read_public_json(public, data_url + '/run.json')
    return parse(config, teams, organizations, runs, contest, page)
