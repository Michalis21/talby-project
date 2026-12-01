"""Extract a checksum-verified official runtime archive within its destination."""
from pathlib import Path
import sys,zipfile
source,destination=map(Path,sys.argv[1:3]);root=destination.resolve();root.mkdir(parents=True,exist_ok=True)
with zipfile.ZipFile(source) as archive:
    entries=archive.infolist()
    if len(entries)>300 or sum(e.file_size for e in entries)>500_000_000:raise ValueError('Unexpected runtime archive size')
    for item in entries:
        target=(root/item.filename).resolve()
        if not target.is_relative_to(root) or item.external_attr>>16&0o170000==0o120000:raise ValueError('Unsafe archive entry')
    archive.extractall(root)
print('Local AI runtime extracted safely.')
