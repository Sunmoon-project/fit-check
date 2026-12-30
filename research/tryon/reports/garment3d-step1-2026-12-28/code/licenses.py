import importlib.metadata as M
for d in sorted(M.distributions(), key=lambda d: d.metadata['Name'].lower()):
    m = d.metadata; lic = m.get('License-Expression') or (m.get('License') or '').split('\n')[0][:60] or '; '.join(c.split('::')[-1].strip() for c in m.get_all('Classifier', []) if c.startswith('License'))
    print(f"{m['Name']}|{d.version}|{lic}|https://pypi.org/project/{m['Name']}/{d.version}/")
