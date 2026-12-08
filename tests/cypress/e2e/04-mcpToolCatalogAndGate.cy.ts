import {createUser, deleteUser, grantRoles, revokeRoles} from '@jahia/cypress';
import {
    MCP_URL, TOOL, ToolCall, callToolAs, confirmed, createApiToken, deleteApiToken, deleteSkill, executeTool, expectWhitelistUnchanged,
    getSkills, graphqlAs, listTools, removeSkill, saveSkill, setWhitelist, toolPayload
} from '../support/mcp';

// The community module contributes its tools to mcp-server's /modules/mcp endpoint. mcp-server 1.x
// admits a user who holds its mcp permission on the root node or on a site (the roles editor,
// reviewer, translator, site-administrator and server-administrator grant it). The community tools
// then enforce their own gate: the caller must hold the 'admin' permission on the repository root.
// EDITOR is an editor of systemsite, so mcp-server admits them and the community tools refuse them.
describe('MCP Community tools — catalog and administrator gate', () => {
    const TOKEN_NAME = 'mcp-cypress-catalog-token';
    const EDITOR = 'mcp-community-editor';
    const NO_ROLE = 'mcp-community-no-role';
    const EDITOR_PASSWORD = 'Password123!';
    const EDITOR_SITE = '/sites/systemsite';
    const PROBE_SKILL = 'cypress-nonadmin-probe';
    let apiToken: string;

    before(() => {
        cy.login();
        createApiToken(TOKEN_NAME).then(token => {
            apiToken = token;
        });
        createUser(EDITOR, EDITOR_PASSWORD);
        createUser(NO_ROLE, EDITOR_PASSWORD);
        // The helper answers without checking the mutation: check it, or a failed grant leaves a user
        // that mcp-server refuses before any community tool runs.
        grantRoles(EDITOR_SITE, ['editor'], EDITOR, 'USER').its('data.jcr.mutateNode.grantRoles').should('eq', true);
        setWhitelist(['query:currentUser']);
        removeSkill(PROBE_SKILL);
    });

    after(() => {
        removeSkill(PROBE_SKILL);
        setWhitelist([]);
        revokeRoles(EDITOR_SITE, ['editor'], EDITOR, 'USER');
        deleteUser(EDITOR);
        deleteUser(NO_ROLE);
        deleteApiToken(TOKEN_NAME);
    });

    it('lists the four community tools alongside the mcp-server catalog', () => {
        listTools(apiToken).then(response => {
            expect(response.status).to.eq(200);
            const names: string[] = response.body.result.tools.map((t: {name: string}) => t.name);
            expect(names).to.include.members([TOOL.execute, TOOL.introspect, TOOL.listSkills, TOOL.getSkill]);
        });
    });

    it('announces community.graphql.execute as destructive and the others as read-only', () => {
        listTools(apiToken).then(response => {
            const byName = (name: string) => response.body.result.tools.find((t: {name: string}) => t.name === name);
            expect(byName(TOOL.execute).annotations.destructiveHint).to.eq(true);
            [TOOL.introspect, TOOL.listSkills, TOOL.getSkill].forEach(name => {
                expect(byName(name).annotations.readOnlyHint, name).to.eq(true);
            });
        });
    });

    it('lets an administrator call a community tool', () => {
        executeTool(apiToken, {query: '{ currentUser { name } }'})
            .its('body.result.isError').should('eq', false);
    });

    // The tool community.graphql.execute is destructive: mcp-server asks the confirmation before the
    // tool runs, so the administrator gate answers the confirmed call.
    [
        {name: TOOL.execute, args: {query: '{ currentUser { name } }'}, destructive: true},
        {name: TOOL.introspect, args: {}, destructive: false},
        {name: TOOL.listSkills, args: {}, destructive: false},
        {name: TOOL.getSkill, args: {name: 'default/hello-jahia'}, destructive: false}
    ].forEach(({name, args, destructive}) => {
        it(`refuses ${name} to a non-administrator with a forbidden error`, () => {
            const send: ToolCall = a => callToolAs(EDITOR, EDITOR_PASSWORD, name, a);
            (destructive ? confirmed(send, args) : send(args)).then(response => {
                expect(response.status).to.eq(200);
                expect(response.body.result.isError).to.eq(true);
                expect(toolPayload(response).error.code).to.eq('forbidden');
            });
        });
    });

    // Control of the tests above: without a role that grants mcp, mcp-server refuses the user itself.
    it('lets mcp-server refuse with 403 a user who holds the mcp permission nowhere', () => {
        callToolAs(NO_ROLE, EDITOR_PASSWORD, TOOL.listSkills, {}).then(response => {
            expect(response.status).to.eq(403);
            expect(response.body.error.code).to.eq(-32003);
            expect(response.body.error.message).to.contain('permission mcp');
            expect(response.body).not.to.have.property('result');
        });
    });

    it('rejects an unauthenticated tools/call with 401 (mcp-server authentication)', () => {
        cy.request({
            method: 'POST',
            url: MCP_URL,
            headers: {'Content-Type': 'application/json'},
            body: {jsonrpc: '2.0', id: 1, method: 'tools/call', params: {name: TOOL.listSkills, arguments: {}}},
            failOnStatusCode: false
        }).its('status').should('eq', 401);
    });

    // --- The communityMcp GraphQL operations themselves are admin-only ---

    const refused = (body: {data?: {communityMcp?: unknown} | null; errors?: unknown[]}) => {
        const hasErrors = Array.isArray(body.errors) && body.errors.length > 0;
        const noData = !body.data || body.data.communityMcp === null || body.data.communityMcp === undefined;
        expect(hasErrors || noData, JSON.stringify(body)).to.eq(true);
        expect(JSON.stringify(body.data || {}), 'no payload leaked').not.to.match(/hello-jahia|currentUser|"whitelist":\[/);
    };

    it('refuses the communityMcp settings query to a non-administrator', () => {
        graphqlAs(EDITOR, EDITOR_PASSWORD, '{ communityMcp { settings { whitelist } } }').then(response => {
            refused(response.body);
        });
    });

    it('refuses the communityMcp skills query to a non-administrator', () => {
        graphqlAs(EDITOR, EDITOR_PASSWORD, '{ communityMcp { skills { name content } } }').then(response => {
            refused(response.body);
        });
    });

    it('refuses saveSettings to a non-administrator and leaves the whitelist unchanged', () => {
        setWhitelist(['query:currentUser']);
        graphqlAs(EDITOR, EDITOR_PASSWORD, 'mutation { communityMcp { saveSettings(whitelist: ["admin"]) } }').then(response => {
            refused(response.body);
        });
        expectWhitelistUnchanged(['query:currentUser']);
    });

    it('refuses saveSkill to a non-administrator and stores nothing', () => {
        graphqlAs(EDITOR, EDITOR_PASSWORD, `mutation { communityMcp { saveSkill(name: "${PROBE_SKILL}", content: "x") } }`).then(response => {
            refused(response.body);
        });
        getSkills().then(result => {
            expect(result.data.communityMcp.skills.map((s: {name: string}) => s.name)).not.to.include(PROBE_SKILL);
        });
    });

    it('refuses deleteSkill to a non-administrator and keeps the skill', () => {
        saveSkill(PROBE_SKILL, 'kept');
        graphqlAs(EDITOR, EDITOR_PASSWORD, `mutation { communityMcp { deleteSkill(name: "${PROBE_SKILL}") } }`).then(response => {
            refused(response.body);
        });
        getSkills().then(result => {
            expect(result.data.communityMcp.skills.map((s: {name: string}) => s.name)).to.include(PROBE_SKILL);
        });
        deleteSkill(PROBE_SKILL);
    });

    it('refuses the communityMcp operations to an unauthenticated caller', () => {
        cy.request({
            method: 'POST',
            url: '/modules/graphql',
            headers: {'Content-Type': 'application/json'},
            body: {query: '{ communityMcp { settings { whitelist } } }'},
            failOnStatusCode: false
        }).then(response => {
            refused(response.body);
        });
    });
});
