import {DocumentNode} from 'graphql';
import {CONFIRMATION_TOKEN, McpResponse, TOOL, callTool, createApiToken, deleteApiToken, listTools, setWhitelist, toolPayload} from '../support/mcp';

// Version 1.x of mcp-server asks the user to confirm each call of a destructive tool (destructiveTools=confirm,
// the default), and community.graphql.execute is destructive. Its first call runs nothing, and the token it
// returns runs once, and only the document it was issued for. Each claim is checked against the
// repository, not only against the answer.
describe('MCP Community tools — confirmation of community.graphql.execute', () => {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const getContentsChildren: DocumentNode = require('graphql-tag/loader!../fixtures/graphql/query/getContentsChildren.graphql');
    const deleteNodeByPath: DocumentNode = require('graphql-tag/loader!../fixtures/graphql/mutation/deleteNodeByPath.graphql');
    /* eslint-enable @typescript-eslint/no-require-imports */

    const TOKEN_NAME = 'mcp-cypress-confirmation-token';
    const PROBE = 'mcp-cypress-confirmation-probe';
    const PROBE_PATH = `/sites/systemsite/contents/${PROBE}`;
    const ADD_PROBE = `mutation { jcr { addNode(parentPathOrId: "/sites/systemsite/contents", name: "${PROBE}", ` +
        'primaryNodeType: "jnt:contentFolder") { uuid } } }';
    let apiToken: string;

    /** The probe node names found under /sites/systemsite/contents, read as root outside the tools. */
    const probeNodes = () => cy.apollo({query: getContentsChildren, variables: {names: [PROBE]}})
        .then(result => result.data.jcr.nodeByPath.children.nodes.map((n: {name: string}) => n.name));
    const removeProbe = () => cy.apollo({mutation: deleteNodeByPath, variables: {path: PROBE_PATH}, errorPolicy: 'all'});

    const execute = (args: Record<string, unknown>) => callTool(apiToken, TOOL.execute, args);
    const tokenOf = (response: McpResponse): string => toolPayload(response).error.details.token;
    const expectInvalidToken = (reason: string) => (response: McpResponse) => {
        expect(response.body.result.isError).to.eq(true);
        const error = toolPayload(response).error;
        expect(error.code).to.eq('confirmation_invalid');
        expect(error.details.reason).to.eq(reason);
    };

    before(() => {
        cy.login();
        createApiToken(TOKEN_NAME).then(token => {
            apiToken = token;
        });
    });

    beforeEach(() => {
        cy.login();
        removeProbe();
        setWhitelist(['mutation:jcr.addNode']);
    });

    after(() => {
        removeProbe();
        setWhitelist([]);
        deleteApiToken(TOKEN_NAME);
    });

    it('lists an optional confirmationToken argument on community.graphql.execute only', () => {
        listTools(apiToken).then(response => {
            const byName = (name: string) => response.body.result.tools.find(t => t.name === name);
            const executeSchema = byName(TOOL.execute).inputSchema;
            expect(executeSchema.properties[CONFIRMATION_TOKEN].type).to.eq('string');
            expect(executeSchema.required ?? []).not.to.include(CONFIRMATION_TOKEN);
            [TOOL.introspect, TOOL.listSkills, TOOL.getSkill].forEach(name => {
                expect(byName(name).inputSchema.properties ?? {}, name).not.to.have.property(CONFIRMATION_TOKEN);
            });
        });
    });

    it('runs nothing on the first call and answers confirmation_required with a token', () => {
        execute({query: ADD_PROBE}).then(response => {
            expect(response.body.result.isError).to.eq(true);
            const error = toolPayload(response).error;
            expect(error.code).to.eq('confirmation_required');
            expect(error.details.token).to.be.a('string').and.not.be.empty;
        });
        probeNodes().should('deep.equal', []);
    });

    it('runs the document when the same call comes back with its token', () => {
        execute({query: ADD_PROBE}).then(first => {
            execute({query: ADD_PROBE, [CONFIRMATION_TOKEN]: tokenOf(first)})
                .its('body.result.isError').should('eq', false);
        });
        probeNodes().should('deep.equal', [PROBE]);
    });

    it('refuses the token of a query sent with a mutation, and runs nothing', () => {
        execute({query: '{ currentUser { name } }'}).then(first => {
            execute({query: ADD_PROBE, [CONFIRMATION_TOKEN]: tokenOf(first)}).then(expectInvalidToken('input_changed'));
        });
        probeNodes().should('deep.equal', []);
    });

    it('runs a confirmed document once: the same token is refused the second time', () => {
        execute({query: ADD_PROBE}).then(first => {
            const confirmedCall = {query: ADD_PROBE, [CONFIRMATION_TOKEN]: tokenOf(first)};
            execute(confirmedCall).its('body.result.isError').should('eq', false);
            probeNodes().should('deep.equal', [PROBE]);
            removeProbe();
            execute(confirmedCall).then(expectInvalidToken('already_used'));
        });
        probeNodes().should('deep.equal', []);
    });
});
