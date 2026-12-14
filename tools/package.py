"""Run after npm run build on the development computer. No downloads at the event."""
from hashlib import sha256
from pathlib import Path
from urllib.request import urlretrieve
from zipfile import ZIP_DEFLATED, ZipFile
import re

node = 'node-v24.13.0-win-x64'
archive = Path('.pack', node + '.zip')
archive.parent.mkdir(exist_ok=True)
if not archive.exists():
    urlretrieve('https://nodejs.org/dist/v24.13.0/' + archive.name, archive)
if sha256(archive.read_bytes()).hexdigest() != 'ca2742695be8de44027d71b3f53a4bdb36009b95575fe1ae6f7f0b5ce091cb88':
    raise ValueError('Unexpected runtime package checksum')

def files_in(folder):
    return [p for p in sorted(Path(folder).rglob('*')) if p.is_file() and
            not any(part.startswith('.') or part == '__pycache__' for part in p.parts)]

# Reject stale or incomplete bundles before replacing an existing release.
dist = Path('dist')
index = (dist / 'index.html').read_text(encoding='utf-8')
for item in files_in('public'):
    if (dist / item.relative_to('public')).read_bytes() != item.read_bytes():
        raise ValueError(f'Mismatch: {item}. Run npm run build again.')
for asset in re.findall(r'(?:src|href)="/([^"]+)"', index):
    if not (dist / asset).is_file():
        raise FileNotFoundError(asset)
if 'src/main.tsx' in index or 'assets/' not in index:
    raise ValueError('Expected a production build')

release = Path('release')
release.mkdir(exist_ok=True)
checksums = []
for edition in ['Windows-x64', 'Static', 'Source']:
    name = 'VietnamQuest-Touch-' + edition + '.zip'
    path = release / name
    temp = path.with_suffix('.partial')
    files = ['README.md', 'server.mjs']
    folders = ['docs']
    prefix = 'VietnamQuest-Touch/'
    if edition == 'Source':
        folders += ['public', 'src', 'tests', 'tools']
        files += ['package.json', 'package-lock.json', 'vite.config.ts', 'tsconfig.json',
                  'playwright.config.ts', 'index.html', '.gitignore', '.prettierrc', 'Start.cmd']
    else:
        folders += ['dist']
        if edition == 'Windows-x64':
            files += ['Start.cmd']
    with ZipFile(temp, 'w', ZIP_DEFLATED, compresslevel=6) as out:
        for file in files:
            out.write(file, prefix + file)
        for folder in folders:
            for item in files_in(folder):
                out.write(item, prefix + item.as_posix())
        if edition == 'Windows-x64':
            with ZipFile(archive) as upstream:
                for file in ['node.exe', 'LICENSE']:
                    out.writestr(prefix + 'runtime/' + file, upstream.read(node + '/' + file))
            tip = ('仅适用于允许执行本机程序的 Windows x64 一体机。\n'
                   '先复制到本机并完整解压，再双击 Start.cmd，保留服务窗口。无需安装开发工具。\n'
                   '如浏览器未打开，请点 docs 文件夹中「现场速查.html」里的本机地址。\n')
        else:
            tip = ('把 dist 文件夹作为学校许可的本机静态服务网站根目录，绑定 127.0.0.1:18180。\n'
                   '静态包不含运行环境，附带的 server.mjs 仅供已有 Node.js 的技术人员选用。\n')
        if edition != 'Source':
            tip += ('请使用新版 Chrome 或 Edge 访问 http://127.0.0.1:18180/ ，不要直接打开 index.html。\n'
                    '正式运行请沿用原地址、浏览器和用户配置。不要清除站点数据。\n'
                    '学生到场前由工作人员点首页齿轮，首次设置并确认 6 位数字密码。请妥善保管。\n'
                    '验证密码后点设备检测，先做四人同按与各自选答案的彩排，再核对库存。\n'
                    '操作指引见 docs/现场速查.html 与 docs/工作人员操作说明.md。\n')
            out.writestr(prefix + '先读我.txt', tip.replace('\n', '\r\n').encode('utf-8-sig'))
    with ZipFile(temp) as check:
        bad = check.testzip()
        if bad:
            raise ValueError('Damaged file: ' + bad)
    temp.replace(path)
    checksum = sha256(path.read_bytes()).hexdigest() + '  ' + name
    print(checksum)
    checksums.append(checksum)
(release / 'SHA256SUMS.txt').write_text('\n'.join(checksums) + '\n', encoding='ascii')
